from pathlib import Path
from fastapi.testclient import TestClient
from app.db import ensure_user_with_board, get_board_for_user, init_db
from app.main import app


def test_database_created_automatically_if_missing(isolated_database: Path) -> None:
    assert not isolated_database.exists()
    init_db()
    assert isolated_database.exists()
    board = get_board_for_user("user")
    assert len(board.columns) == 5
    assert len(board.cards) == 8


def test_board_requires_authentication() -> None:
    with TestClient(app) as client:
        get_res = client.get("/api/board")
        assert get_res.status_code == 401

        put_res = client.put("/api/board", json={"columns": [], "cards": {}})
        assert put_res.status_code == 401


def test_get_and_update_board_persists_in_sqlite() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200

        board_res = client.get("/api/board")
        assert board_res.status_code == 200
        board = board_res.json()
        assert len(board["columns"]) == 5
        assert board["columns"][0]["title"] == "Backlog"
        assert "card-1" in board["cards"]

        # Rename first column, edit card-1, move card-1 to Review, add card-99
        board["columns"][0]["title"] = "Prioritized Backlog"
        board["columns"][0]["cardIds"] = ["card-2"]
        board["columns"][3]["cardIds"].append("card-1")
        board["cards"]["card-1"]["title"] = "Updated roadmap themes"
        board["cards"]["card-99"] = {
            "id": "card-99",
            "title": "New backend card",
            "details": "Persisted in SQLite.",
        }
        board["columns"][0]["cardIds"].append("card-99")

        put_res = client.put("/api/board", json=board)
        assert put_res.status_code == 200
        assert put_res.json()["columns"][0]["title"] == "Prioritized Backlog"

        # Fetch again to verify persistence in SQLite
        after_res = client.get("/api/board")
        assert after_res.status_code == 200
        saved = after_res.json()
        assert saved["columns"][0]["title"] == "Prioritized Backlog"
        assert "card-1" in saved["columns"][3]["cardIds"]
        assert saved["cards"]["card-1"]["title"] == "Updated roadmap themes"
        assert saved["cards"]["card-99"]["title"] == "New backend card"


def test_put_board_validates_payload() -> None:
    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        invalid_res = client.put("/api/board", json={"columns": "not-a-list"})
        assert invalid_res.status_code == 422

        altered_cols = client.put(
            "/api/board",
            json={"columns": [{"id": "col-backlog", "title": "Backlog", "cardIds": []}], "cards": {}},
        )
        assert altered_cols.status_code == 422

        board = client.get("/api/board").json()
        board["cards"]["card-orphan"] = {
            "id": "card-orphan",
            "title": "Hidden card",
            "details": "Not in any column",
        }
        orphan_res = client.put("/api/board", json=board)
        assert orphan_res.status_code == 422


def test_multi_user_board_isolation() -> None:
    ensure_user_with_board("alice", "alicepass")

    with TestClient(app) as client:
        # Log in as default user and clear their cards
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        user_board = client.get("/api/board").json()
        for col in user_board["columns"]:
            col["cardIds"] = []
        user_board["cards"] = {}
        assert client.put("/api/board", json=user_board).status_code == 200

        # Log in as alice and verify her board still has the 8 seeded cards
        login_alice = client.post(
            "/api/auth/login",
            json={"username": "alice", "password": "alicepass"},
        )
        assert login_alice.status_code == 200
        alice_board = client.get("/api/board").json()
        assert len(alice_board["cards"]) == 8
