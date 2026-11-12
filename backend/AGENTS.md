# Backend Architecture

## Overview
Python 3.12+ FastAPI application managed with `uv`. Serves REST API endpoints under `/api/*` and mounts static frontend assets at `/`.

## Directory Structure
- `pyproject.toml`: Dependencies and `pytest` configuration managed by `uv`.
- `app/`
  - `__init__.py`: Package marker.
  - `main.py`: FastAPI application entrypoint, database lifespan initialization, `/api/health`, `/api/board` (`GET`, `PUT`), `/api/ai/test` (`POST`), `/api/chat` (`POST`), and static file mount at `/`.
  - `models.py`: Pydantic models (`Card`, `Column`, `BoardData`, `ChatMessage`, `ChatRequest`, `AIResponse`).
  - `db.py`: SQLite database initialization, seeding, user credential verification, and per-user Kanban JSON read/write helpers (`get_board_for_user`, `update_board_for_user`).
  - `auth.py`: Session-cookie authentication (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`) backed by the `users` table in SQLite.
  - `ai.py`: OpenRouter integration (`openai/gpt-oss-120b`) using `OPENROUTER_API_KEY` from `.env`, `POST /api/ai/test` connectivity check, and structured output chat (`chat_with_ai`) returning `AIResponse`.
- `static/`
  - `index.html`: Fallback static HTML when running outside Docker; replaced by Next.js static export in Docker.
- `tests/`
  - `conftest.py`: Configures an isolated temporary SQLite database (`DATABASE_PATH`) per test.
  - `test_health.py`: Tests `/api/health` and static file serving at `/`.
  - `test_auth.py`: Tests login, session cookie verification, invalid credentials, and logout.
  - `test_board.py`: Tests auto-creation of SQLite DB, `/api/board` CRUD persistence, payload validation, and multi-user board isolation.
  - `test_ai.py`: Unit and live OpenRouter connectivity tests (`openai/gpt-oss-120b`).
  - `test_chat.py`: Mocked and live OpenRouter structured output tests for `POST /api/chat`.
