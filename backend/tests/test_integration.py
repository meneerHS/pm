import json
from typing import Any
import httpx
import pytest
from fastapi.testclient import TestClient
from app.main import app


class DummyResponse:
    def __init__(self, payload: dict[str, Any]) -> None:
        self._payload = payload

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict[str, Any]:
        return self._payload


def test_full_end_to_end_project_management_workflow(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Integration test covering registration, multi-board CRUD, rich cards,
    per-board AI chat persistence, admin user management, and cascade cleanup."""
    monkeypatch.setenv("OPENROUTER_API_KEY", "integration-key")

    with TestClient(app) as admin_client, TestClient(app) as member_client:
        # 1. Member registers and updates profile
        reg = member_client.post(
            "/api/auth/register",
            json={
                "username": "pm_lead",
                "password": "strongpassword",
                "display_name": "PM Lead",
                "email": "pm@example.com",
            },
        )
        assert reg.status_code == 201
        member_id = reg.json()["id"]

        profile = member_client.patch(
            "/api/users/me",
            json={"display_name": "Principal PM"},
        )
        assert profile.status_code == 200
        assert profile.json()["display_name"] == "Principal PM"

        # 2. Member creates a second blank board and adds rich cards
        sprint_res = member_client.post(
            "/api/boards",
            json={
                "name": "Sprint 42",
                "description": "Core API launch tasks",
                "template": "blank",
            },
        )
        assert sprint_res.status_code == 201
        sprint_id = sprint_res.json()["id"]
        sprint_data = sprint_res.json()["data"]
        sprint_data["cards"]["card-api"] = {
            "id": "card-api",
            "title": "Build multi-board API",
            "details": "Expose CRUD endpoints with ownership checks.",
            "priority": "high",
            "dueDate": "2026-12-20",
            "tags": ["backend", "api"],
            "assignee": "Principal PM",
            "checklist": [
                {"id": "c-1", "text": "Schema migration", "done": True},
                {"id": "c-2", "text": "Integration tests", "done": False},
            ],
        }
        sprint_data["columns"][2]["cardIds"].append("card-api")

        put_res = member_client.put(f"/api/boards/{sprint_id}", json=sprint_data)
        assert put_res.status_code == 200
        assert put_res.json()["card_count"] == 1

        # 3. AI chat mutates Sprint 42 (marks task done and moves to Done)
        ai_updated = json.loads(json.dumps(sprint_data))
        ai_updated["cards"]["card-api"]["checklist"][1]["done"] = True
        ai_updated["columns"][2]["cardIds"] = []
        ai_updated["columns"][4]["cardIds"] = ["card-api"]

        async def fake_ai_post(self: httpx.AsyncClient, url: str, **kwargs: Any) -> DummyResponse:
            return DummyResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "message": "Completed integration tests and moved Build multi-board API to Done.",
                                        "board": ai_updated,
                                    }
                                )
                            }
                        }
                    ]
                }
            )

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_ai_post)

        chat_res = member_client.post(
            f"/api/boards/{sprint_id}/chat",
            json={"message": "Finish integration tests and move card-api to Done"},
        )
        assert chat_res.status_code == 200
        assert chat_res.json()["board"] is not None

        # Verify board summary reflects 1/1 done and chat transcript persisted
        refreshed = member_client.get(f"/api/boards/{sprint_id}").json()
        assert refreshed["done_count"] == 1
        assert refreshed["data"]["cards"]["card-api"]["checklist"][1]["done"] is True
        chat_hist = member_client.get(f"/api/boards/{sprint_id}/chat").json()
        assert len(chat_hist) == 2

        # 4. Admin logs in, inspects users, sees pm_lead has 2 boards, promotes & deletes cleanly
        assert (
            admin_client.post(
                "/api/auth/login",
                json={"username": "user", "password": "password"},
            ).status_code
            == 200
        )
        users = admin_client.get("/api/users").json()
        pm_user = next(u for u in users if u["id"] == member_id)
        assert pm_user["board_count"] == 2

        # Deleting member cascades their boards and invalidates their session
        assert admin_client.delete(f"/api/users/{member_id}").status_code == 200
        assert member_client.get("/api/auth/me").status_code == 401
        assert member_client.get("/api/boards").status_code == 401
