from fastapi.testclient import TestClient
from app.auth import COOKIE_NAME, create_session_token
from app.main import app


def test_me_unauthenticated() -> None:
    with TestClient(app) as client:
        response = client.get("/api/auth/me")
        assert response.status_code == 401


def test_login_invalid_credentials() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "wrong"},
        )
        assert response.status_code == 401
        assert response.json()["detail"] == "Invalid username or password"


def test_login_and_logout_flow() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200
        assert login_res.json() == {"username": "user"}
        assert "pm_session" in login_res.cookies

        me_res = client.get("/api/auth/me")
        assert me_res.status_code == 200
        assert me_res.json() == {"username": "user"}

        logout_res = client.post("/api/auth/logout")
        assert logout_res.status_code == 200
        assert logout_res.json() == {"status": "logged_out"}

        me_after = client.get("/api/auth/me")
        assert me_after.status_code == 401


def test_expired_or_tampered_session_token_rejected() -> None:
    with TestClient(app) as client:
        expired_token = create_session_token("user", ttl_seconds=-10)
        client.cookies.set(COOKIE_NAME, expired_token)
        assert client.get("/api/auth/me").status_code == 401

        valid_token = create_session_token("user")
        tampered_token = f"{valid_token[:-1]}{'0' if valid_token[-1] != '0' else '1'}"
        client.cookies.set(COOKIE_NAME, tampered_token)
        assert client.get("/api/auth/me").status_code == 401
