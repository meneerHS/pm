from typing import Any
import httpx
import pytest
from fastapi.testclient import TestClient
from app.ai import (
    CONNECTIVITY_PROMPT,
    OPENROUTER_MODEL,
    OPENROUTER_URL,
    call_openrouter,
)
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


async def test_call_openrouter_sends_expected_headers_and_model(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")
    captured: dict[str, Any] = {}

    async def fake_post(
        self: httpx.AsyncClient,
        url: str,
        *,
        headers: dict[str, str],
        json: dict[str, Any],
    ) -> DummyResponse:
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        return DummyResponse(
            {"choices": [{"message": {"content": " 4 \n"}}]}
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    reply = await call_openrouter(CONNECTIVITY_PROMPT)

    assert reply == "4"
    assert captured["url"] == OPENROUTER_URL
    assert captured["headers"]["Authorization"] == "Bearer test-secret-key"
    assert captured["headers"]["Content-Type"] == "application/json"
    assert captured["json"] == {
        "model": OPENROUTER_MODEL,
        "messages": [{"role": "user", "content": CONNECTIVITY_PROMPT}],
    }


def test_ai_test_sanitizes_upstream_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret-key")

    async def failing_post(self: httpx.AsyncClient, *args: Any, **kwargs: Any) -> Any:
        raise httpx.ConnectError("internal-upstream-host.local connection refused")

    monkeypatch.setattr(httpx.AsyncClient, "post", failing_post)

    with TestClient(app) as client:
        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        res = client.post("/api/ai/test")
        assert res.status_code == 502
        assert res.json()["detail"] == "OpenRouter request failed"
        assert "internal-upstream-host.local" not in res.text


def test_ai_test_endpoint_requires_auth_and_handles_missing_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with TestClient(app) as client:
        unauth_res = client.post("/api/ai/test")
        assert unauth_res.status_code == 401

        client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
        missing_key_res = client.post("/api/ai/test")
        assert missing_key_res.status_code == 500


@pytest.mark.live
def test_live_openrouter_connectivity() -> None:
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"username": "user", "password": "password"},
        )
        assert login_res.status_code == 200

        res = client.post("/api/ai/test")
        assert res.status_code == 200
        data = res.json()
        assert "4" in data["response"]
