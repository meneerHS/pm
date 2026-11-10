import hashlib
import hmac
import os
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel

router = APIRouter(prefix="/api/auth", tags=["auth"])

COOKIE_NAME = "pm_session"
SECRET_KEY = os.environ.get("SESSION_SECRET", "pm-mvp-local-secret-key")

VALID_USERS = {
    "user": "password",
}


class LoginRequest(BaseModel):
    username: str
    password: str


def create_session_token(username: str) -> str:
    signature = hmac.new(
        SECRET_KEY.encode("utf-8"),
        username.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{username}:{signature}"


def verify_session_token(token: str) -> str | None:
    if ":" not in token:
        return None
    username, signature = token.split(":", 1)
    expected = hmac.new(
        SECRET_KEY.encode("utf-8"),
        username.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if hmac.compare_digest(signature, expected) and username in VALID_USERS:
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
    expected_password = VALID_USERS.get(payload.username)
    if not expected_password or payload.password != expected_password:
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = create_session_token(payload.username)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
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
