import base64
from collections import defaultdict, deque
import hashlib
import hmac
import json
import os
import secrets
import time
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from app.db import (
    create_user,
    get_user_by_username,
    is_token_revoked,
    revoke_token,
    user_exists,
    verify_user_credentials,
)
from app.models import RegisterRequest, UserProfile

router = APIRouter(prefix="/api/auth", tags=["auth"])

COOKIE_NAME = "pm_session"
SESSION_TTL_SECONDS = 60 * 60 * 24
SECRET_KEY = os.environ.get("SESSION_SECRET") or secrets.token_hex(32)


class RateLimiter:
    """In-memory sliding-window rate limiter keyed by client or user identifier."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> deque[float]:
        bucket = self._buckets[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def check(self, key: str) -> None:
        now = time.monotonic()
        if len(self._prune(key, now)) >= self.max_requests:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please try again later.",
            )

    def record(self, key: str) -> None:
        now = time.monotonic()
        self._prune(key, now).append(now)

    def hit(self, key: str) -> None:
        self.check(key)
        self.record(key)

    def clear(self, key: str | None = None) -> None:
        if key is None:
            self._buckets.clear()
        else:
            self._buckets.pop(key, None)


login_rate_limiter = RateLimiter(max_requests=10, window_seconds=60)
register_rate_limiter = RateLimiter(max_requests=10, window_seconds=60)


def _is_cookie_secure() -> bool:
    return os.environ.get("COOKIE_SECURE", "").lower() in ("1", "true", "yes")


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=128)
    password: str = Field(min_length=1, max_length=128)


def create_session_token(
    username: str,
    ttl_seconds: int = SESSION_TTL_SECONDS,
) -> str:
    expires_at = int(time.time()) + ttl_seconds
    payload_bytes = json.dumps(
        {"u": username, "exp": expires_at, "jti": secrets.token_hex(16)},
        separators=(",", ":"),
    ).encode("utf-8")
    encoded_payload = base64.urlsafe_b64encode(payload_bytes).rstrip(b"=").decode("ascii")
    signature = hmac.new(
        SECRET_KEY.encode("utf-8"),
        encoded_payload.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{encoded_payload}.{signature}"


def _parse_session_token(token: str) -> tuple[str, int, str] | None:
    parts = token.split(".", 1)
    if len(parts) != 2:
        return None
    encoded_payload, signature = parts
    expected = hmac.new(
        SECRET_KEY.encode("utf-8"),
        encoded_payload.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(signature, expected):
        return None

    padded = encoded_payload + "=" * (-len(encoded_payload) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        username = data["u"]
        expires_at = int(data["exp"])
        jti = data["jti"]
    except (ValueError, KeyError, TypeError):
        return None

    if not isinstance(username, str) or not isinstance(jti, str) or not jti:
        return None
    if expires_at <= int(time.time()):
        return None
    return username, expires_at, jti


def verify_session_token(token: str) -> str | None:
    parsed = _parse_session_token(token)
    if parsed is None:
        return None
    username, _, jti = parsed
    if not is_token_revoked(jti) and user_exists(username):
        return username
    return None


def set_session_cookie(response: Response, username: str) -> None:
    token = create_session_token(username)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=_is_cookie_secure(),
        max_age=SESSION_TTL_SECONDS,
        path="/",
    )


def revoke_session_cookie(
    response: Response,
    pm_session: str | None,
) -> None:
    if pm_session:
        parsed = _parse_session_token(pm_session)
        if parsed is not None:
            _, expires_at, jti = parsed
            revoke_token(jti, expires_at)
    response.delete_cookie(key=COOKIE_NAME, path="/", secure=_is_cookie_secure())


def get_current_user(pm_session: str | None = Cookie(default=None)) -> str:
    if not pm_session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    username = verify_session_token(pm_session)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid session")
    return username


def get_current_user_profile(
    username: str = Depends(get_current_user),
) -> UserProfile:
    profile = get_user_by_username(username)
    if profile is None:
        raise HTTPException(status_code=401, detail="Invalid session")
    return profile


def require_admin(
    profile: UserProfile = Depends(get_current_user_profile),
) -> UserProfile:
    if profile.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return profile


@router.post("/register", response_model=UserProfile, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
) -> UserProfile:
    client_ip = request.client.host if request.client else "unknown"
    register_rate_limiter.hit(client_ip)
    try:
        profile = create_user(
            username=payload.username,
            password=payload.password,
            display_name=payload.display_name or payload.username,
            email=payload.email,
            role="member",
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    set_session_cookie(response, profile.username)
    return profile


@router.post("/login", response_model=UserProfile)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
) -> UserProfile:
    client_ip = request.client.host if request.client else "unknown"
    login_rate_limiter.check(client_ip)
    if not verify_user_credentials(payload.username, payload.password):
        login_rate_limiter.record(client_ip)
        raise HTTPException(status_code=401, detail="Invalid username or password")

    login_rate_limiter.clear(client_ip)
    profile = get_user_by_username(payload.username)
    if profile is None:
        raise HTTPException(status_code=401, detail="Invalid username or password")
    set_session_cookie(response, profile.username)
    return profile


@router.post("/logout")
def logout(
    response: Response,
    pm_session: str | None = Cookie(default=None),
) -> dict[str, str]:
    revoke_session_cookie(response, pm_session)
    return {"status": "logged_out"}


@router.get("/me", response_model=UserProfile)
def get_me(profile: UserProfile = Depends(get_current_user_profile)) -> UserProfile:
    return profile
