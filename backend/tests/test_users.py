from fastapi.testclient import TestClient
from app.auth import COOKIE_NAME
from app.main import app


def test_user_profile_update_and_password_change() -> None:
    with TestClient(app) as client:
        reg_res = client.post(
            "/api/auth/register",
            json={
                "username": "alice",
                "password": "password123",
                "display_name": "Alice",
                "email": "alice@example.com",
            },
        )
        assert reg_res.status_code == 201
        old_cookie = reg_res.cookies.get(COOKIE_NAME)

        patch_res = client.patch(
            "/api/users/me",
            json={"display_name": "Alice Smith", "email": "alice.smith@example.com"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["display_name"] == "Alice Smith"
        assert patch_res.json()["email"] == "alice.smith@example.com"

        # Invalid email rejected
        assert (
            client.patch("/api/users/me", json={"email": "bad-email"}).status_code
            == 422
        )

        # Wrong current password rejected
        bad_pw = client.post(
            "/api/users/me/password",
            json={"current_password": "wrong", "new_password": "newpassword123"},
        )
        assert bad_pw.status_code == 400

        # Valid password change rotates session and invalidates old token
        ok_pw = client.post(
            "/api/users/me/password",
            json={"current_password": "password123", "new_password": "newpassword123"},
        )
        assert ok_pw.status_code == 200
        assert client.get("/api/auth/me").status_code == 200

        # Old token revoked
        if old_cookie:
            other_client = TestClient(app)
            other_client.cookies.set(COOKIE_NAME, old_cookie)
            assert other_client.get("/api/auth/me").status_code == 401

        # Verify login with old password fails and new password succeeds
        assert client.post("/api/auth/logout").status_code == 200
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "alice", "password": "password123"},
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "alice", "password": "newpassword123"},
            ).status_code
            == 200
        )


def test_self_delete_account_and_last_admin_guard() -> None:
    with TestClient(app) as client:
        # Default admin cannot delete themselves when they are the only admin
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )
        wrong_pw = client.request(
            "DELETE",
            "/api/users/me",
            json={"password": "wrong"},
        )
        assert wrong_pw.status_code == 400

        last_admin = client.request(
            "DELETE",
            "/api/users/me",
            json={"password": "password"},
        )
        assert last_admin.status_code == 400
        assert "last admin" in last_admin.json()["detail"].lower()

        # Member can delete their own account
        assert client.post("/api/auth/logout").status_code == 200
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "tempuser", "password": "password123"},
            ).status_code
            == 201
        )
        del_res = client.request(
            "DELETE",
            "/api/users/me",
            json={"password": "password123"},
        )
        assert del_res.status_code == 200
        assert client.get("/api/auth/me").status_code == 401
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "tempuser", "password": "password123"},
            ).status_code
            == 401
        )


def test_admin_user_management_and_rbac() -> None:
    with TestClient(app) as client:
        # Register a non-admin member -> blocked from admin endpoints
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "member1", "password": "password123"},
            ).status_code
            == 201
        )
        assert client.get("/api/users").status_code == 403
        assert (
            client.post(
                "/api/users",
                json={"username": "other", "password": "password123", "role": "member"},
            ).status_code
            == 403
        )
        assert client.patch("/api/users/1", json={"role": "member"}).status_code == 403
        assert client.delete("/api/users/1").status_code == 403

        # Log in as admin
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )

        # List users
        users_res = client.get("/api/users")
        assert users_res.status_code == 200
        users = users_res.json()
        assert len(users) == 2
        admin_user = next(u for u in users if u["username"] == "user")
        member_user = next(u for u in users if u["username"] == "member1")
        assert admin_user["board_count"] == 1
        assert member_user["board_count"] == 1

        # Cannot demote last admin
        assert (
            client.patch(
                f"/api/users/{admin_user['id']}",
                json={"role": "member"},
            ).status_code
            == 400
        )

        # Cannot self-delete via admin endpoint
        assert client.delete(f"/api/users/{admin_user['id']}").status_code == 400

        # Create a new admin user
        create_res = client.post(
            "/api/users",
            json={
                "username": "second_admin",
                "password": "password123",
                "display_name": "Second Admin",
                "email": "admin2@example.com",
                "role": "admin",
            },
        )
        assert create_res.status_code == 201
        second_admin = create_res.json()
        assert second_admin["role"] == "admin"

        # Duplicate create fails with 409
        assert (
            client.post(
                "/api/users",
                json={"username": "second_admin", "password": "password123"},
            ).status_code
            == 409
        )

        # Update member role & display name & reset password
        update_res = client.patch(
            f"/api/users/{member_user['id']}",
            json={
                "display_name": "Updated Member",
                "role": "admin",
                "password": "resetpassword123",
            },
        )
        assert update_res.status_code == 200
        assert update_res.json()["display_name"] == "Updated Member"
        assert update_res.json()["role"] == "admin"

        # Non-existent user returns 404
        assert client.patch("/api/users/99999", json={"display_name": "X"}).status_code == 404
        assert client.delete("/api/users/99999").status_code == 404

        # Delete second_admin succeeds
        assert client.delete(f"/api/users/{second_admin['id']}").status_code == 200
        assert len(client.get("/api/users").json()) == 2
