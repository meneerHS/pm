# Project Management MVP

A Kanban board web application with a built-in AI assistant. Built with Next.js (static export), FastAPI, SQLite, and OpenRouter (`openai/gpt-oss-120b`).

## Prerequisites

- Docker
- `.env` file in the project root containing `OPENROUTER_API_KEY=<your-key>`

## Quick Start (Docker)

- **Windows (PowerShell)**: `.\scripts\start.ps1` (stop with `.\scripts\stop.ps1`)
- **Windows (CMD)**: `scripts\start.bat` (stop with `scripts\stop.bat`)
- **macOS / Linux**: `./scripts/start.sh` (stop with `./scripts/stop.sh`)

Open `http://localhost:8000` and sign in with:
- **Username**: `user`
- **Password**: `password`

## Testing

- **Backend unit & integration tests**:
  ```bash
  cd backend && uv run pytest
  ```
- **Frontend unit tests**:
  ```bash
  npm --prefix frontend run test:unit
  ```
- **End-to-end tests**:
  ```bash
  npm --prefix frontend run test:e2e
  ```
