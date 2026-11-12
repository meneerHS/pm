import json
from typing import Any
import httpx
import pytest
from fastapi.testclient import TestClient
from app.ai import OPENROUTER_MODEL, OPENROUTER_URL
from app.main import app


class DummyResponse:
    def __init__(self, payload: dict[str, Any], status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            request = httpx.Request("POST", OPENROUTER_URL)
            response = httpx.Response(self.status_code, request=request)
            raise httpx.HTTPStatusError(
                "HTTP error", request=request, response=response
            )

    def json(self) -> dict[str, Any]:
        return self._payload


def test_chat_requires_authentication() -> None:
    with TestClient(app) as client:
        res = client.post("/api/chat", json={"message": "Hello"})
        assert res.status_code == 401


def test_chat_rejects_abusive_input_sizes() -> None:
    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        # Empty message
        assert client.post("/api/chat", json={"message": ""}).status_code == 422

        # Oversized message (> 2000 chars)
        assert (
            client.post("/api/chat", json={"message": "a" * 2001}).status_code
            == 422
        )

        # Oversized history (> 20 turns)
        too_much_history = [
            {"role": "user", "content": "hi"} for _ in range(21)
        ]
        assert (
            client.post(
                "/api/chat",
                json={"message": "hello", "history": too_much_history},
            ).status_code
            == 422
        )


def test_chat_rejects_corrupted_board_from_ai(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")

    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        original_board = client.get("/api/board").json()

        # Case 1: AI returns a column referencing a non-existent card ID
        bad_ref_board = json.loads(json.dumps(original_board))
        bad_ref_board["columns"][0]["cardIds"].append("ghost-card-999")

        monkeypatch.setattr(
            httpx,
            "post",
            lambda *a, **kw: DummyResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {"message": "Updated", "board": bad_ref_board}
                                )
                            }
                        }
                    ]
                }
            ),
        )
        res1 = client.post("/api/chat", json={"message": "Break card refs"})
        assert res1.status_code == 502

        # Case 2: AI deletes or alters fixed column IDs
        bad_cols_board = json.loads(json.dumps(original_board))
        bad_cols_board["columns"] = bad_cols_board["columns"][:1]
        bad_cols_board["cards"] = {
            cid: bad_cols_board["cards"][cid]
            for cid in bad_cols_board["columns"][0]["cardIds"]
        }

        monkeypatch.setattr(
            httpx,
            "post",
            lambda *a, **kw: DummyResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {"message": "Deleted cols", "board": bad_cols_board}
                                )
                            }
                        }
                    ]
                }
            ),
        )
        res2 = client.post("/api/chat", json={"message": "Delete columns"})
        assert res2.status_code == 502

        # Original board in SQLite remains untouched
        assert client.get("/api/board").json() == original_board


def test_chat_mocked_question_does_not_modify_board(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")
    captured: dict[str, Any] = {}

    def fake_post(
        url: str,
        *,
        headers: dict[str, str],
        json: dict[str, Any],
        timeout: float,
    ) -> DummyResponse:
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        ai_reply = {
            "message": "There are 2 cards in Backlog.",
            "board": None,
        }
        return DummyResponse(
            {"choices": [{"message": {"content": json_dumps(ai_reply)}}]}
        )

    def json_dumps(obj: Any) -> str:
        return json.dumps(obj)

    monkeypatch.setattr(httpx, "post", fake_post)

    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        res = client.post(
            "/api/chat",
            json={
                "message": "How many cards are in Backlog?",
                "history": [
                    {"role": "user", "content": "Hi"},
                    {"role": "assistant", "content": "Hello! How can I help?"},
                ],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["message"] == "There are 2 cards in Backlog."
        assert body["board"] is None

        # Verify request sent to OpenRouter includes system prompt with board, history, and response_format
        sent = captured["json"]
        assert sent["model"] == OPENROUTER_MODEL
        assert sent["max_tokens"] == 4096
        assert sent["response_format"]["type"] == "json_schema"
        messages = sent["messages"]
        assert len(messages) == 4
        assert messages[0]["role"] == "system"
        assert "Align roadmap themes" in messages[0]["content"]
        assert messages[1] == {"role": "user", "content": "Hi"}
        assert messages[2] == {
            "role": "assistant",
            "content": "Hello! How can I help?",
        }
        assert messages[3] == {
            "role": "user",
            "content": "How many cards are in Backlog?",
        }


def test_chat_mocked_board_update_persists_in_sqlite(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")

    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        initial_board = client.get("/api/board").json()
        updated_board = json.loads(json.dumps(initial_board))
        updated_board["cards"]["card-99"] = {
            "id": "card-99",
            "title": "AI Created Card",
            "details": "Added by AI assistant.",
        }
        updated_board["columns"][0]["cardIds"].append("card-99")

        def fake_post(
            url: str,
            *,
            headers: dict[str, str],
            json: dict[str, Any],
            timeout: float,
        ) -> DummyResponse:
            ai_reply = {
                "message": "I added 'AI Created Card' to Backlog.",
                "board": updated_board,
            }
            return DummyResponse(
                {"choices": [{"message": {"content": json_lib.dumps(ai_reply)}}]}
            )

        import json as json_lib

        monkeypatch.setattr(httpx, "post", fake_post)

        res = client.post(
            "/api/chat",
            json={"message": "Add 'AI Created Card' to Backlog"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["message"] == "I added 'AI Created Card' to Backlog."
        assert body["board"] is not None
        assert "card-99" in body["board"]["cards"]

        # Confirm persistence in SQLite via GET /api/board
        persisted = client.get("/api/board").json()
        assert "card-99" in persisted["cards"]
        assert persisted["cards"]["card-99"]["title"] == "AI Created Card"
        assert "card-99" in persisted["columns"][0]["cardIds"]


def test_chat_live_openrouter_question_and_board_mutation() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200

        # 1. Informational question: should not modify the board
        q_res = client.post(
            "/api/chat",
            json={
                "message": "How many cards are currently in the Backlog column? Do not modify the board.",
                "history": [],
            },
        )
        assert q_res.status_code == 200, q_res.text
        q_body = q_res.json()
        assert isinstance(q_body["message"], str) and len(q_body["message"]) > 0
        assert "2" in q_body["message"] or "two" in q_body["message"].lower()
        assert q_body["board"] is None

        # 2. Board mutation: create 'Launch MVP' in Done and move 'Align roadmap themes' to Review
        m_res = client.post(
            "/api/chat",
            json={
                "message": (
                    "Create a new card titled 'Launch MVP' with details 'Ship to production' "
                    "in the 'Done' column, and move the card 'Align roadmap themes' to the 'Review' column."
                ),
                "history": [
                    {
                        "role": "user",
                        "content": "How many cards are currently in the Backlog column? Do not modify the board.",
                    },
                    {"role": "assistant", "content": q_body["message"]},
                ],
            },
        )
        assert m_res.status_code == 200, m_res.text
        m_body = m_res.json()
        assert isinstance(m_body["message"], str) and len(m_body["message"]) > 0
        assert m_body["board"] is not None

        updated_board = m_body["board"]
        columns_by_title = {col["title"]: col for col in updated_board["columns"]}
        cards_by_id = updated_board["cards"]

        # Verify 'Align roadmap themes' (card-1) moved from Backlog to Review
        assert "card-1" not in columns_by_title["Backlog"]["cardIds"]
        assert "card-1" in columns_by_title["Review"]["cardIds"]

        # Verify 'Launch MVP' exists in Done
        done_card_titles = [
            cards_by_id[cid]["title"]
            for cid in columns_by_title["Done"]["cardIds"]
            if cid in cards_by_id
        ]
        assert "Launch MVP" in done_card_titles

        # Verify persisted in SQLite
        persisted = client.get("/api/board").json()
        assert persisted == updated_board
