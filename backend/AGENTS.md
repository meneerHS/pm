# Backend Architecture

## Overview
Python 3.12+ FastAPI application managed with `uv`. Serves REST API endpoints under `/api/*` and mounts static frontend assets at `/`.

## Directory Structure
- `pyproject.toml`: Dependencies and `pytest` configuration managed by `uv`.
- `app/`
  - `__init__.py`: Package marker.
  - `main.py`: FastAPI application entrypoint, router registration, `/api/health` endpoint, and static file mount at `/`.
  - `auth.py`: Session-cookie authentication (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`) and `get_current_user` dependency.
- `static/`
  - `index.html`: Fallback static HTML when running outside Docker; replaced by Next.js static export in Docker.
- `tests/`
  - `test_health.py`: Tests `/api/health` and static file serving at `/`.
  - `test_auth.py`: Tests login, session cookie verification, invalid credentials, and logout.
