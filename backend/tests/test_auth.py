from fastapi.testclient import TestClient
from app.auth import COOKIE_NAME, create_session_token
from app.db import get_connection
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


def test_logged_out_token_cannot_be_reused() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200
        stolen_cookie = login_res.cookies.get(COOKIE_NAME)
        assert stolen_cookie

        assert client.post("/api/auth/logout").status_code == 200

        client.cookies.set(COOKIE_NAME, stolen_cookie)
        assert client.get("/api/auth/me").status_code == 401


def test_passwords_are_hashed_in_sqlite() -> None:
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )
    with get_connection() as conn:
        row = conn.execute(
            "SELECT password FROM users WHERE username = ?",
            ("user",),
        ).fetchone()
        assert row is not None
        assert str(row["password"]).startswith("scrypt$")
        assert str(row["password"]) != "password"


def test_login_rate_limiting_and_input_bounds() -> None:
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "u" * 129, "password": "password"},
            ).status_code
            == 422
        )
        for _ in range(10):
            res = client.post(
                "/api/auth/login",
                json={"username": "user", "password": "wrong"},
            )
            assert res.status_code == 401
        blocked = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert blocked.status_code == 429
