import json
from pathlib import Path
import sqlite3
from typing import Any
import httpx
import pytest
from fastapi.testclient import TestClient
from app.db import INITIAL_BOARD_DATA, _initialized_dbs, get_board_for_user, init_db
from app.main import app


class DummyResponse:
    def __init__(self, payload: dict[str, Any], status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict[str, Any]:
        return self._payload


def test_multiple_boards_crud_and_templates() -> None:
    with TestClient(app) as client:
        assert client.get("/api/boards").status_code == 401

        assert (
            client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )

        initial_boards = client.get("/api/boards").json()
        assert len(initial_boards) == 1
        first_id = initial_boards[0]["id"]
        assert initial_boards[0]["name"] == "Product Roadmap"
        assert initial_boards[0]["card_count"] == 8
        assert initial_boards[0]["done_count"] == 2

        # Create a blank board
        blank_res = client.post(
            "/api/boards",
            json={
                "name": "Q1 Launch",
                "description": "Launch readiness checklist",
                "template": "blank",
            },
        )
        assert blank_res.status_code == 201
        blank_board = blank_res.json()
        assert blank_board["name"] == "Q1 Launch"
        assert blank_board["description"] == "Launch readiness checklist"
        assert blank_board["card_count"] == 0
        assert len(blank_board["data"]["columns"]) == 5

        # Create a starter board
        starter_res = client.post(
            "/api/boards",
            json={"name": "Mobile App", "template": "starter"},
        )
        assert starter_res.status_code == 201
        assert starter_res.json()["card_count"] == 8

        # List shows all 3 boards
        listed = client.get("/api/boards").json()
        assert len(listed) == 3

        # Rename board and update description
        patch_res = client.patch(
            f"/api/boards/{blank_board['id']}",
            json={"name": "Q1 Release Plan", "description": "Updated scope"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["name"] == "Q1 Release Plan"
        assert patch_res.json()["description"] == "Updated scope"

        # Save rich card data with overdue date, tags, assignee, and checklist
        board_data = patch_res.json()["data"]
        board_data["cards"]["card-rich"] = {
            "id": "card-rich",
            "title": "Finalize release notes",
            "details": "Coordinate with marketing and support.",
            "priority": "urgent",
            "dueDate": "2020-01-15",
            "tags": ["release", "docs", "release"],
            "assignee": "Jordan",
            "checklist": [
                {"id": "sub-1", "text": "Draft changelog", "done": True},
                {"id": "sub-2", "text": "Get sign-off", "done": False},
            ],
        }
        board_data["columns"][0]["cardIds"].append("card-rich")

        put_res = client.put(f"/api/boards/{blank_board['id']}", json=board_data)
        assert put_res.status_code == 200
        saved = put_res.json()
        assert saved["card_count"] == 1
        assert saved["overdue_count"] == 1
        saved_card = saved["data"]["cards"]["card-rich"]
        assert saved_card["priority"] == "urgent"
        assert saved_card["tags"] == ["release", "docs"]
        assert saved_card["assignee"] == "Jordan"
        assert len(saved_card["checklist"]) == 2

        # Delete blank board
        assert client.delete(f"/api/boards/{blank_board['id']}").status_code == 200
        assert client.get(f"/api/boards/{blank_board['id']}").status_code == 404
        assert len(client.get("/api/boards").json()) == 2
        assert client.get(f"/api/boards/{first_id}").status_code == 200


def test_board_ownership_and_validation_edge_cases() -> None:
    with TestClient(app) as client:
        # Register alice and get her board ID
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "alice_b", "password": "password123"},
            ).status_code
            == 201
        )
        alice_board_id = client.get("/api/boards").json()[0]["id"]

        # Register bob and verify he cannot read, modify, chat with, or delete alice's board
        assert (
            client.post(
                "/api/auth/register",
                json={"username": "bob_b", "password": "password123"},
            ).status_code
            == 201
        )
        assert client.get(f"/api/boards/{alice_board_id}").status_code == 404
        assert (
            client.patch(
                f"/api/boards/{alice_board_id}",
                json={"name": "Hijacked"},
            ).status_code
            == 404
        )
        assert (
            client.put(
                f"/api/boards/{alice_board_id}",
                json=INITIAL_BOARD_DATA,
            ).status_code
            == 404
        )
        assert client.delete(f"/api/boards/{alice_board_id}").status_code == 404
        assert client.get(f"/api/boards/{alice_board_id}/chat").status_code == 404
        assert client.delete(f"/api/boards/{alice_board_id}/chat").status_code == 404

        # Validation: blank board name, invalid dueDate, >8 tags, duplicate checklist IDs
        assert (
            client.post("/api/boards", json={"name": "   "}).status_code == 422
        )
        bob_board = client.get("/api/boards").json()[0]
        bob_detail = client.get(f"/api/boards/{bob_board['id']}").json()["data"]

        bad_date = json.loads(json.dumps(bob_detail))
        bad_date["cards"]["card-1"]["dueDate"] = "not-a-date"
        assert (
            client.put(f"/api/boards/{bob_board['id']}", json=bad_date).status_code
            == 422
        )

        too_many_tags = json.loads(json.dumps(bob_detail))
        too_many_tags["cards"]["card-1"]["tags"] = [f"t{i}" for i in range(9)]
        assert (
            client.put(f"/api/boards/{bob_board['id']}", json=too_many_tags).status_code
            == 422
        )

        dup_checklist = json.loads(json.dumps(bob_detail))
        dup_checklist["cards"]["card-1"]["checklist"] = [
            {"id": "dup", "text": "Item 1", "done": False},
            {"id": "dup", "text": "Item 2", "done": True},
        ]
        assert (
            client.put(f"/api/boards/{bob_board['id']}", json=dup_checklist).status_code
            == 422
        )


def test_per_board_persistent_chat_history(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")
    captured_prompts: list[str] = []

    with TestClient(app) as client:
        assert (
            client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )
        board_a = client.get("/api/boards").json()[0]
        board_b = client.post(
            "/api/boards",
            json={"name": "Second Board", "template": "blank"},
        ).json()

        async def fake_post(self: httpx.AsyncClient, url: str, **kwargs: Any) -> DummyResponse:
            captured_prompts.append(kwargs["json"]["messages"][1]["content"])
            return DummyResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {"message": "Noted for this board.", "board": None}
                                )
                            }
                        }
                    ]
                }
            )

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

        # Send message on board A
        res1 = client.post(
            f"/api/boards/{board_a['id']}/chat",
            json={"message": "Summarize backlog"},
        )
        assert res1.status_code == 200

        # Stored messages on board A has 2 turns; board B has 0 turns
        hist_a = client.get(f"/api/boards/{board_a['id']}/chat").json()
        assert len(hist_a) == 2
        assert hist_a[0]["role"] == "user"
        assert hist_a[0]["content"] == "Summarize backlog"
        assert hist_a[1]["role"] == "assistant"
        assert hist_a[1]["content"] == "Noted for this board."
        assert client.get(f"/api/boards/{board_b['id']}/chat").json() == []

        # Second turn without explicit history automatically uses persisted DB history
        res2 = client.post(
            f"/api/boards/{board_a['id']}/chat",
            json={"message": "Follow up question"},
        )
        assert res2.status_code == 200
        assert "Summarize backlog" in captured_prompts[-1]
        assert len(client.get(f"/api/boards/{board_a['id']}/chat").json()) == 4

        # Clear chat history
        assert client.delete(f"/api/boards/{board_a['id']}/chat").status_code == 200
        assert client.get(f"/api/boards/{board_a['id']}/chat").json() == []


def test_legacy_mvp_sqlite_schema_migrates_seamlessly(isolated_database: Path) -> None:
    # Build a legacy MVP database (users without role/email/display_name, boards with UNIQUE(user_id))
    conn = sqlite3.connect(str(isolated_database))
    with conn:
        conn.execute(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE boards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE NOT NULL,
                board_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )
        legacy_board = {
            "columns": [
                {"id": "col-backlog", "title": "Legacy Backlog", "cardIds": ["c1"]},
                {"id": "col-discovery", "title": "Discovery", "cardIds": []},
                {"id": "col-progress", "title": "In Progress", "cardIds": []},
                {"id": "col-review", "title": "Review", "cardIds": []},
                {"id": "col-done", "title": "Done", "cardIds": []},
            ],
            "cards": {
                "c1": {"id": "c1", "title": "Legacy Card", "details": "Preserved"}
            },
        }
        conn.execute(
            "INSERT INTO users (username, password, created_at) VALUES (?, ?, ?)",
            ("user", "password", "2026-01-01T00:00:00Z"),
        )
        conn.execute(
            "INSERT INTO boards (user_id, board_json, updated_at) VALUES (?, ?, ?)",
            (1, json.dumps(legacy_board), "2026-01-01T00:00:00Z"),
        )
    conn.close()

    _initialized_dbs.discard(isolated_database.resolve())
    init_db(isolated_database)

    # Legacy card preserved with default rich metadata and user upgraded to admin
    migrated = get_board_for_user("user", db_path=isolated_database)
    assert migrated.columns[0].title == "Legacy Backlog"
    assert migrated.cards["c1"].title == "Legacy Card"
    assert migrated.cards["c1"].priority == "medium"
    assert migrated.cards["c1"].tags == []

    # User can now create a second board (UNIQUE constraint removed)
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200
        assert login_res.json()["role"] == "admin"

        second_res = client.post(
            "/api/boards",
            json={"name": "Second Board After Migration", "template": "blank"},
        )
        assert second_res.status_code == 201
        assert len(client.get("/api/boards").json()) == 2
