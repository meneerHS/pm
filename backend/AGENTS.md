# Backend Architecture

## Overview
Python 3.12+ FastAPI application managed with `uv`. Serves REST API endpoints under `/api/*` and mounts static frontend assets at `/`.

## Directory Structure
- `pyproject.toml`: Dependencies (`fastapi`, `uvicorn`, `httpx`, `python-dotenv`, `pydantic`) and dev dependencies (`pytest`, `pytest-asyncio`, `pytest-cov`) managed by `uv`.
- `app/`
  - `__init__.py`: Package marker.
  - `main.py`: FastAPI application entrypoint, security headers middleware, database lifespan initialization, `/api/health`, legacy `/api/board` and `/api/chat` endpoints, `/api/ai/test`, router registration, and static file mount at `/`.
  - `models.py`: Pydantic models for rich cards (`ChecklistItem`, `Card` with priority/dueDate/tags/assignee/checklist), `Column`, `BoardData`, `BoardSummary`, `BoardDetail`, user management models (`UserProfile`, `AdminUserView`, `RegisterRequest`, etc.), and AI chat models.
  - `db.py`: SQLite database initialization, automatic in-place migration from legacy MVP schema, user CRUD & `scrypt` password hashing, multi-board CRUD, and per-board persistent chat history (`chat_messages`).
  - `auth.py`: Session-cookie authentication (`/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`), rate limiting, token revocation, and `require_admin` dependency.
  - `users.py`: Self-service account routes (`/api/users/me`, `/api/users/me/password`, `DELETE /api/users/me`) and admin user management routes (`/api/users`, `/api/users/{user_id}`).
  - `boards.py`: Multi-board CRUD routes (`/api/boards`, `/api/boards/{board_id}`) and per-board persistent AI chat routes (`/api/boards/{board_id}/chat`).
  - `ai.py`: OpenRouter integration (`openai/gpt-oss-120b`) using `OPENROUTER_API_KEY` from `.env`, connectivity check, and structured output chat (`chat_with_ai`).
- `static/`
  - `index.html`: Fallback static HTML when running outside Docker; replaced by Next.js static export in Docker.
- `tests/`
  - `conftest.py`: Configures an isolated temporary SQLite database (`DATABASE_PATH`) and resets rate limiters per test.
  - `test_health.py`: Tests `/api/health`, security headers, and static file serving at `/`.
  - `test_auth.py`: Tests login, registration, session cookies, token revocation, and rate limiting.
  - `test_users.py`: Tests profile updates, password changes, self-delete, and admin user management RBAC.
  - `test_board.py`: Tests legacy `/api/board` CRUD and multi-user isolation.
  - `test_boards.py`: Tests multi-board CRUD, templates, ownership isolation, rich card validation, persistent per-board chat history, and legacy schema migration.
  - `test_ai.py`: Unit and live OpenRouter connectivity tests (`openai/gpt-oss-120b`).
  - `test_chat.py`: Mocked and live OpenRouter structured output tests for `POST /api/chat`.
  - `test_integration.py`: Full end-to-end multi-user, multi-board, rich-card, AI chat, and admin lifecycle integration test.
