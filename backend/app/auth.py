import hashlib
import hmac
import os
import secrets
import time
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel
from app.db import user_exists, verify_user_credentials

router = APIRouter(prefix="/api/auth", tags=["auth"])

COOKIE_NAME = "pm_session"
SESSION_TTL_SECONDS = 60 * 60 * 24
SECRET_KEY = os.environ.get("SESSION_SECRET") or secrets.token_hex(32)


class LoginRequest(BaseModel):
    username: str
    password: str


def create_session_token(
    username: str,
    ttl_seconds: int = SESSION_TTL_SECONDS,
) -> str:
    expires_at = int(time.time()) + ttl_seconds
    payload = f"{username}:{expires_at}"
    signature = hmac.new(
        SECRET_KEY.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}:{signature}"


def verify_session_token(token: str) -> str | None:
    parts = token.split(":", 2)
    if len(parts) != 3:
        return None
    username, expires_str, signature = parts
    try:
        expires_at = int(expires_str)
    except ValueError:
        return None
    if expires_at <= int(time.time()):
        return None

    payload = f"{username}:{expires_at}"
    expected = hmac.new(
        SECRET_KEY.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if hmac.compare_digest(signature, expected) and user_exists(username):
        return username
    return None


def get_current_user(pm_session: str | None = Cookie(default=None)) -> str:
    if not pm_session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    username = verify_session_token(pm_session)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid session")
    return username


@router.post("/login")
def login(payload: LoginRequest, response: Response) -> dict[str, str]:
    if not verify_user_credentials(payload.username, payload.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = create_session_token(payload.username)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=SESSION_TTL_SECONDS,
        path="/",
    )
    return {"username": payload.username}


@router.post("/logout")
def logout(response: Response) -> dict[str, str]:
    response.delete_cookie(key=COOKIE_NAME, path="/")
    return {"status": "logged_out"}


@router.get("/me")
def get_me(username: str = Depends(get_current_user)) -> dict[str, str]:
    return {"username": username}
