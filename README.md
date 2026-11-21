# Project Management Studio

A multi-user, multi-board Kanban project management web application with a built-in AI assistant. Built with Next.js (static export), FastAPI, SQLite, and OpenRouter (`openai/gpt-oss-120b`).

## Prerequisites

- Docker
- `.env` file in the project root containing `OPENROUTER_API_KEY=<your-key>`

## Quick Start (Docker)

- **Windows (PowerShell)**: `.\scripts\start.ps1` (stop with `.\scripts\stop.ps1`)
- **Windows (CMD)**: `scripts\start.bat` (stop with `scripts\stop.bat`)
- **macOS / Linux**: `./scripts/start.sh` (stop with `./scripts/stop.sh`)

Open `http://localhost:8000` and register a new account or sign in with the seeded admin account:
- **Username**: `user`
- **Password**: `password`

## Testing

- **Backend unit & integration tests with coverage**:
  ```bash
  cd backend && uv run pytest --cov=app --cov-report=term-missing
  ```
- **Frontend unit tests with coverage**:
  ```bash
  npm --prefix frontend run test:coverage
  ```
- **End-to-end tests** (requires built frontend `npm --prefix frontend run build`):
  ```bash
  npm --prefix frontend run test:e2e
  ```
