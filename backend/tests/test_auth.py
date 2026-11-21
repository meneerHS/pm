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
        body = login_res.json()
        assert body["username"] == "user"
        assert body["role"] == "admin"
        assert "pm_session" in login_res.cookies

        me_res = client.get("/api/auth/me")
        assert me_res.status_code == 200
        assert me_res.json()["username"] == "user"
        assert me_res.json()["role"] == "admin"

        logout_res = client.post("/api/auth/logout")
        assert logout_res.status_code == 200
        assert logout_res.json() == {"status": "logged_out"}

        me_after = client.get("/api/auth/me")
        assert me_after.status_code == 401


def test_register_creates_member_with_starter_board_and_cookie() -> None:
    with TestClient(app) as client:
        reg_res = client.post(
            "/api/auth/register",
            json={
                "username": "new_dev",
                "password": "secretpassword",
                "display_name": "New Dev",
                "email": "dev@example.com",
            },
        )
        assert reg_res.status_code == 201
        profile = reg_res.json()
        assert profile["username"] == "new_dev"
        assert profile["display_name"] == "New Dev"
        assert profile["email"] == "dev@example.com"
        assert profile["role"] == "member"
        assert COOKIE_NAME in reg_res.cookies

        me_res = client.get("/api/auth/me")
        assert me_res.status_code == 200
        assert me_res.json()["username"] == "new_dev"

        boards_res = client.get("/api/boards")
        assert boards_res.status_code == 200
        boards = boards_res.json()
        assert len(boards) == 1
        assert boards[0]["name"] == "Product Roadmap"
        assert boards[0]["card_count"] == 8

        # Duplicate username returns 409
        dup_res = client.post(
            "/api/auth/register",
            json={"username": "new_dev", "password": "anotherpassword"},
        )
        assert dup_res.status_code == 409


def test_register_validation_rejects_bad_inputs() -> None:
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "ab", "password": "password123"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "bad name!", "password": "password123"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "validuser", "password": "123"},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/auth/register",
                json={
                    "username": "validuser",
                    "password": "password123",
                    "email": "not-an-email",
                },
            ).status_code
            == 422
        )


def test_expired_or_tampered_session_token_rejected() -> None:
    with TestClient(app) as client:
        expired_token = create_session_token("user", ttl_seconds=-10)
        client.cookies.set(COOKIE_NAME, expired_token)
        assert client.get("/api/auth/me").status_code == 401

        valid_token = create_session_token("user")
        tampered_token = f"{valid_token[:-1]}{'0' if valid_token[-1] != '0' else '1'}"
        client.cookies.set(COOKIE_NAME, tampered_token)
        assert client.get("/api/auth/me").status_code == 401

        client.cookies.set(COOKIE_NAME, "malformed-without-dot")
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
