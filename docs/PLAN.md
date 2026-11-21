# Project Management MVP - Implementation Plan

## Architecture & Key Decisions
- **Frontend**: Next.js 16 (App Router, static export `output: 'export'`), React 19, TypeScript, Tailwind CSS v4, `@dnd-kit`.
- **Backend**: Python 3.12+ with FastAPI, managed by `uv`. Serves the static Next.js build at `/` and exposes REST API routes under `/api/*`.
- **Container & Scripts**: Packaged into a single Docker image listening on port `8000` (`http://localhost:8000`). Managed via start/stop scripts in `scripts/` for Windows (`.ps1`, `.bat`), macOS, and Linux (`.sh`), with a host volume mount for SQLite database persistence and `--env-file .env`.
- **Authentication**: Backend session/cookie authentication validating hardcoded MVP credentials (`user` / `password`) while associating requests with a user record in the database.
- **Database**: Local SQLite database (`data/pm.db` mounted from host) storing users and per-user Kanban JSON state, initialized automatically if missing.
- **AI Integration**: OpenRouter API (`OPENROUTER_API_KEY` from `.env`) using model `openai/gpt-oss-120b` with Structured Outputs to answer user messages and optionally return an updated Kanban board.

---

## Part 1: Plan
Enrich this document to plan out each of these parts in detail, with substeps listed out as a checklist to be checked off by the agent, and with tests and success criteria for each. Also create an `AGENTS.md` file inside the `frontend` directory that describes the existing code there. Ensure the user checks and approves the plan.

### Substeps
- [x] Inspect the existing `frontend/` codebase, tests, and configuration.
- [x] Create `frontend/AGENTS.md` documenting the frontend tech stack, directory structure, components, state management, color tokens, and test commands.
- [x] Enrich `docs/PLAN.md` with detailed checklists, testing plans, and success criteria for Parts 1 through 10.
- [x] Review and obtain user approval on `docs/PLAN.md` before starting Part 2.

### Tests & Success Criteria
- `frontend/AGENTS.md` exists and accurately describes all existing frontend files and conventions.
- `docs/PLAN.md` contains actionable checklists, test plans, and success criteria for all 10 parts.
- User explicitly approves the plan.

---

## Part 2: Scaffolding
Set up the Docker infrastructure, the backend in `backend/` with FastAPI, and write the start and stop scripts in the `scripts/` directory. This should serve example static HTML to confirm that a 'hello world' example works running locally and also make an API call.

### Substeps
- [x] Create `backend/pyproject.toml` configured for `uv` with `fastapi`, `uvicorn[standard]`, `httpx`, `python-dotenv`, `pydantic`, and dev dependencies `pytest` and `pytest-asyncio`.
- [x] Create `backend/app/main.py` with:
  - `GET /api/health` returning `{"status": "ok"}`.
  - Static file mounting at `/` serving `backend/static/index.html`.
- [x] Create `backend/static/index.html` with a minimal "Hello World" page that calls `GET /api/health` via `fetch` and renders the JSON response.
- [x] Update `backend/AGENTS.md` to document the backend structure and conventions.
- [x] Create root `Dockerfile` using `uv` to install Python dependencies and run `uvicorn app.main:app --host 0.0.0.0 --port 8000`.
- [x] Create `.dockerignore` to exclude `node_modules`, `.venv`, `.git`, and local build artifacts.
- [x] Create start and stop scripts in `scripts/` (and update `scripts/AGENTS.md`):
  - `scripts/start.ps1` and `scripts/stop.ps1` (Windows PowerShell)
  - `scripts/start.bat` and `scripts/stop.bat` (Windows CMD)
  - `scripts/start.sh` and `scripts/stop.sh` (macOS / Linux)
  - Start scripts build the image, pass `--env-file .env`, mount host `./data:/app/data` for SQLite persistence, and map port `8000:8000`.

### Tests
- Backend unit test (`backend/tests/test_health.py`) using FastAPI `TestClient` to verify `GET /api/health` returns `200` with `{"status": "ok"}` and `GET /` returns the Hello World HTML.
- Integration test: Run the start script, verify `http://localhost:8000/` and `http://localhost:8000/api/health` respond over HTTP, and run the stop script to verify container shutdown.

### Success Criteria
- `uv run pytest` passes in `backend/`.
- Container builds and starts cleanly via `scripts/start.*`, serves the Hello World page and `/api/health` on `http://localhost:8000`, and stops cleanly via `scripts/stop.*`.

---

## Part 3: Add in Frontend
Now update so that the frontend is statically built and served, so that the app has the demo Kanban board displayed at `/`. Comprehensive unit and integration tests.

### Substeps
- [x] Configure `frontend/next.config.ts` with `output: "export"` so `npm run build` outputs static assets to `frontend/out`.
- [x] Add inline card editing to the frontend Kanban board (`KanbanCard.tsx`, `KanbanColumn.tsx`, `KanbanBoard.tsx`) so users can edit an existing card's `title` and `details` directly in the UI (fulfilling the requirement in `AGENTS.md`).
- [x] Update root `Dockerfile` to a multi-stage build:
  - Stage 1 (`node:22-alpine`): Install frontend dependencies and run `npm run build` to produce `frontend/out`.
  - Stage 2 (`python:3.12-slim` + `uv`): Install backend dependencies and copy `frontend/out` into `/app/static` to be served by FastAPI at `/`.
- [x] Update `frontend/playwright.config.ts` so E2E tests can run against the served application.

### Tests
- Frontend unit tests (`npm --prefix frontend run test:unit`):
  - Verify existing tests pass (rendering 5 columns, renaming a column, adding and deleting a card, `moveCard` logic).
  - Add unit test in `KanbanBoard.test.tsx` for editing an existing card's title and details.
- Backend test verifying static index serving.
- Playwright E2E tests verifying the Kanban board loads at `/`, cards can be added, edited, and dragged between columns.

### Success Criteria
- Visiting `http://localhost:8000/` when running the Docker container displays the full interactive Kanban board.
- Cards can be created, edited, deleted, and moved via drag-and-drop, and columns can be renamed.
- All unit and E2E tests pass.

---

## Part 4: Add in a fake user sign in experience
Now update so that on first hitting `/`, you need to log in with dummy credentials (`"user"`, `"password"`) in order to see the Kanban, and you can log out. Comprehensive tests.

### Substeps
- [x] Implement backend authentication routes in `backend/app/auth.py` (and register in `main.py`):
  - `POST /api/auth/login`: Validates `username == "user"` and `password == "password"`, sets an HTTP-only session cookie (or signed token), and returns `{"username": "user"}` (or `401 Unauthorized` on invalid credentials).
  - `POST /api/auth/logout`: Clears the session cookie and returns `{"status": "logged_out"}`.
  - `GET /api/auth/me`: Returns `{"username": "user"}` if authenticated, or `401 Unauthorized` if not.
- [x] Create `frontend/src/components/LoginForm.tsx` styled with the project color palette (`--navy-dark`, `--primary-blue`, `--secondary-purple`).
- [x] Update `frontend/src/app/page.tsx` (and/or `KanbanBoard.tsx`) to check authentication status via `GET /api/auth/me` on load:
  - When unauthenticated, render `<LoginForm />`.
  - When authenticated, render `<KanbanBoard />` with the signed-in username and a "Log out" button in the header.

### Tests
- Backend unit tests (`backend/tests/test_auth.py`):
  - Login succeeds with `user` / `password` and sets session cookie.
  - Login fails (`401`) with wrong username or password.
  - `GET /api/auth/me` returns `200` when logged in and `401` when logged out.
  - `POST /api/auth/logout` clears the session.
- Frontend unit tests (`LoginForm.test.tsx` / `KanbanBoard.test.tsx`):
  - Renders login screen when unauthenticated, shows error message on invalid credentials, transitions to board on valid login, and returns to login screen on logout.
- Playwright E2E test verifying login flow, session persistence across page reload, and logout flow.

### Success Criteria
- Unauthenticated visitors at `/` only see the sign-in screen.
- Signing in with `user` / `password` displays the Kanban board; invalid credentials show a clear error.
- Clicking "Log out" returns the user to the sign-in screen.
- All backend, frontend unit, and E2E tests pass.

---

## Part 5: Database modeling
Now propose a database schema for the Kanban, saving it as JSON. Document the database approach in `docs/` and get user sign off.

### Substeps
- [x] Create `docs/DATABASE.md` detailing the SQLite database design:
  - Database file location: `data/pm.db` (configurable via `DATABASE_PATH` environment variable for testing).
  - `users` table: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `username TEXT UNIQUE NOT NULL`, `password TEXT NOT NULL`, `created_at TEXT NOT NULL`.
  - `boards` table: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `user_id INTEGER NOT NULL UNIQUE REFERENCES users(id)`, `board_json TEXT NOT NULL`, `updated_at TEXT NOT NULL`.
  - Explanation of JSON structure stored in `board_json` (matching `BoardData`: `columns` array and `cards` dictionary) and automatic seeding of the default `user` account and initial 5-column Kanban board on first startup.
- [x] Present `docs/DATABASE.md` to the user and wait for sign-off before proceeding to Part 6.

### Tests & Success Criteria
- `docs/DATABASE.md` clearly specifies table definitions, JSON payload format, initialization behavior, and future multi-user support.
- User reviews and approves the database schema.

---

## Part 6: Backend
Now add API routes to allow the backend to read and change the Kanban for a given user; test this thoroughly with backend unit tests. The database should be created if it doesn't exist.

### Substeps
- [x] Create `backend/app/db.py` using Python's built-in `sqlite3`:
  - Auto-create parent directory and SQLite database file on startup if it does not exist.
  - Create `users` and `boards` tables (`CREATE TABLE IF NOT EXISTS`).
  - Seed default user (`username="user"`, `password="password"`) and default `initialData` board JSON if not present.
  - Provide helper functions `get_board_for_user(username)` and `update_board_for_user(username, board_data)`.
- [x] Create Pydantic models in `backend/app/models.py` for `Card`, `Column`, and `BoardData` to validate board payloads.
- [x] Add Kanban API routes in `backend/app/main.py`:
  - `GET /api/board`: Requires authenticated user; returns the user's `BoardData` JSON.
  - `PUT /api/board`: Requires authenticated user; validates incoming `BoardData` payload and saves it to SQLite for that user.
- [x] Update `backend/app/auth.py` so login verifies credentials against the `users` table in SQLite.

### Tests
- Backend unit tests (`backend/tests/test_board.py`) using an isolated temporary SQLite database (`tmp_path`):
  - Verify database file and tables are automatically created when missing.
  - Verify `GET /api/board` returns `401` when unauthenticated.
  - Verify `GET /api/board` returns the seeded 5-column initial board for `user`.
  - Verify `PUT /api/board` persists column renames, new/edited/deleted cards, and card movements, and subsequent `GET /api/board` returns the updated data.
  - Verify invalid board payloads return `422 Unprocessable Entity`.
  - Verify multi-user isolation in database helper functions.

### Success Criteria
- SQLite database is automatically created and seeded when absent.
- `GET /api/board` and `PUT /api/board` read and persist board changes per user.
- All backend unit tests pass.

---

## Part 7: Frontend + Backend
Now have the frontend actually use the backend API, so that the app is a proper persistent Kanban board. Test very thoroughly.

### Substeps
- [x] Create `frontend/src/lib/api.ts` with typed functions for `login`, `logout`, `getMe`, `fetchBoard`, and `saveBoard`.
- [x] Update `KanbanBoard.tsx` to fetch the user's board from `GET /api/board` upon authentication instead of only using local in-memory `initialData`.
- [x] Persist all board mutations (`handleDragEnd`, `handleRenameColumn`, `handleAddCard`, `handleEditCard`, `handleDeleteCard`) via `PUT /api/board` while keeping UI updates responsive.
- [x] Refine card and column layout: full-width card typography with bottom action bar (eliminates button overflow), compact header, and natural column heights (`items-start`) on soft slate surface (`#eef2f8`).
- [x] Handle loading and error states cleanly in the UI.

### Tests
- Frontend unit tests (`KanbanBoard.test.tsx`):
  - Mock API calls and verify initial board loads from `GET /api/board` and mutations trigger `PUT /api/board` with updated state.
- Full-stack Playwright E2E tests against the running container:
  - Log in as `user` / `password`.
  - Rename a column, add a card, edit a card, delete a card, and move a card across columns.
  - Reload the page (`page.reload()`) and verify all changes persisted from the SQLite backend.

### Success Criteria
- All Kanban interactions in the browser are saved to SQLite and survive page refreshes and container restarts.
- Unit tests and E2E tests pass.

---

## Part 8: AI connectivity
Now allow the backend to make an AI call via OpenRouter. Test connectivity with a simple "2+2" test and ensure the AI call is working.

### Substeps
- [x] Create `backend/app/ai.py` to load `OPENROUTER_API_KEY` from `.env` (using `python-dotenv`) and call OpenRouter's chat completions endpoint (`https://openrouter.ai/api/v1/chat/completions`) using `httpx` with model `openai/gpt-oss-120b`.
- [x] Add a connectivity test function and endpoint (`POST /api/ai/test` or internal helper) that sends a simple prompt (`"What is 2+2? Reply with just the number."`).

### Tests
- Backend unit tests (`backend/tests/test_ai.py`):
  - Unit test with mocked `httpx` verifying request headers (`Authorization: Bearer ...`), model name (`openai/gpt-oss-120b`), and response handling.
  - Live connectivity test calling OpenRouter with `"What is 2+2?"` and verifying the response contains `"4"`.

### Success Criteria
- Backend successfully authenticates with OpenRouter using `OPENROUTER_API_KEY` from `.env` and gets a valid response from `openai/gpt-oss-120b`.

---

## Part 9: AI Structured Outputs for Kanban updates
Now extend the backend call so that it always calls the AI with the JSON of the Kanban board, plus the user's question (and conversation history). The AI should respond with Structured Outputs that includes the response to the user and optionally an update to the Kanban. Test thoroughly.

### Substeps
- [x] Define Pydantic schemas in `backend/app/models.py`:
  - `ChatMessage`: `role` (`"user"` | `"assistant"`), `content` (`str`).
  - `ChatRequest`: `message` (`str`), `history` (`list[ChatMessage] = []`).
  - `AIResponse`: `message` (`str` - conversational reply to the user) and `board` (`BoardData | None = None` - full updated Kanban board when the user asks to create, edit, move, or delete cards/columns, or `null` when no board modification is needed).
- [x] Update `backend/app/ai.py` to send:
  - System prompt containing instructions and the current user's `BoardData` JSON.
  - Conversation history + new user message.
  - `response_format` using JSON Schema / Structured Outputs matching `AIResponse`.
- [x] Add `POST /api/chat` in `backend/app/main.py`:
  - Requires authenticated user.
  - Loads current board from SQLite.
  - Calls the AI with current board, conversation history, and user message.
  - If `ai_response.board` is present, validates and saves the updated board to SQLite for the user.
  - Returns `{"message": ai_response.message, "board": updated_or_none}`.

### Tests
- Backend unit tests (`backend/tests/test_chat.py`):
  - Mocked AI tests verifying `POST /api/chat` passes board JSON and conversation history, returns the assistant message, and persists the board in SQLite only when `board` is non-null.
  - Live integration tests with OpenRouter (`openai/gpt-oss-120b`):
    - Informational question (e.g., `"How many cards are in Backlog?"`) returns an accurate answer and `board: null`.
    - Mutation request (e.g., `"Create a card titled 'Launch MVP' in Done and move 'Align roadmap themes' to Review"`) returns a confirmation message and an updated `BoardData` that is persisted in SQLite.

### Success Criteria
- `POST /api/chat` reliably returns structured output with both the assistant text response and optional validated Kanban board updates.
- All mocked and live backend tests pass.

---

## Part 10: AI Chat Sidebar UI
Now add a beautiful sidebar widget to the UI supporting full AI chat, and allowing the LLM (as it determines) to update the Kanban based on its Structured Outputs. If the AI updates the Kanban, then the UI should refresh automatically.

### Substeps
- [x] Create `frontend/src/components/ChatSidebar.tsx`:
  - Collapsible or persistent right-hand sidebar styled with the project color scheme (`--navy-dark`, `--primary-blue`, `--secondary-purple`, `--accent-yellow`, `--gray-text`).
  - Displays scrollable message history (user and assistant bubbles), loading indicator while waiting for the AI response, and message input form.
- [x] Integrate `ChatSidebar` into `KanbanBoard.tsx`:
  - Send user messages and conversation history to `POST /api/chat`.
  - Append the assistant reply to the chat history.
  - When the response includes an updated `board`, immediately update the `board` state in `KanbanBoard` so the UI reflects created, edited, or moved cards without requiring a manual page refresh.
- [x] Update `README.md` and `AGENTS.md` files if needed to reflect the completed MVP.

### Tests
- Frontend unit tests (`ChatSidebar.test.tsx` & `KanbanBoard.test.tsx`):
  - Verify sending a message displays the user message, calls `/api/chat`, renders the AI reply, and updates the Kanban board on the screen when `board` is returned.
- Playwright E2E test:
  - Log in, open the AI chat sidebar, ask the AI to create/move a card, and verify the assistant reply appears in the sidebar and the card update appears live on the Kanban board.

### Success Criteria
- Users can converse with the AI in the sidebar to ask questions or create, edit, and move cards.
- Any board modifications returned by the AI immediately update the Kanban board UI and persist in SQLite.
- All frontend unit, backend unit, and E2E tests pass.

---

## Phase 2: Comprehensive Project Management Application

### Part 11: Database Schema Upgrade & Automatic Migration
Upgrade SQLite schema for multi-user profiles/roles, multiple Kanban boards per user, and per-board persistent AI chat history, while auto-migrating existing MVP databases in place.

#### Substeps
- [x] Update `docs/DATABASE.md` with the Phase 2 ER diagram, DDL (`users`, `boards`, `chat_messages`, `revoked_tokens`), and migration rules.
- [x] Upgrade `backend/app/db.py` to support:
  - `users` columns: `id`, `username`, `password`, `display_name`, `email`, `role` (`admin` | `member`), `created_at`.
  - `boards` table (non-unique `user_id`): `id`, `user_id`, `name`, `description`, `board_json`, `created_at`, `updated_at`.
  - `chat_messages` table: `id`, `board_id`, `role`, `content`, `created_at`.
  - Automatic in-place migration from legacy MVP `users` / `boards` schema without data loss.
- [x] Extend `backend/app/models.py` with rich `Card` metadata (`priority`, `dueDate`, `tags`, `assignee`, `checklist`), user models, and board summary/detail models.

#### Tests & Success Criteria
- Unit tests verify fresh DB initialization, seamless migration from legacy MVP SQLite schema, multi-board CRUD, cascade deletes, and rich card validation.

---

### Part 12: User Management & Account APIs
Add self-service registration, profile updates, password changes, account deletion, and admin user management endpoints.

#### Substeps
- [x] Add `POST /api/auth/register` (creates user as `member`, seeds a starter board, sets session cookie, rate-limited).
- [x] Enrich `GET /api/auth/me` and `POST /api/auth/login` to return full `UserProfile` (`id`, `username`, `display_name`, `email`, `role`, `created_at`).
- [x] Add self-service account routes in `backend/app/users.py`:
  - `PATCH /api/users/me` (update `display_name`, `email`).
  - `POST /api/users/me/password` (verify current password, update hash, rotate session).
  - `DELETE /api/users/me` (verify password, block deleting last admin, delete user and revoke session).
- [x] Add admin user management routes (require `role == "admin"`):
  - `GET /api/users`, `POST /api/users`, `PATCH /api/users/{user_id}`, `DELETE /api/users/{user_id}` with last-admin and self-delete safeguards.

#### Tests & Success Criteria
- `backend/tests/test_users.py` covers registration, duplicate usernames, password policy, profile updates, password change, self-delete, and admin RBAC + safeguards.

---

### Part 13: Multiple Kanban Boards & Persistent Per-Board AI Chat APIs
Expose full CRUD for multiple boards per user and persist AI chat history per board.

#### Substeps
- [x] Add `/api/boards` routes in `backend/app/boards.py`:
  - `GET /api/boards`: list user's boards with card/done/overdue counts.
  - `POST /api/boards`: create blank or starter-template board.
  - `GET /api/boards/{board_id}`: fetch board metadata + `BoardData` (owner-scoped).
  - `PATCH /api/boards/{board_id}`: update board `name` and `description`.
  - `PUT /api/boards/{board_id}`: validate and persist full `BoardData`.
  - `DELETE /api/boards/{board_id}`: delete board and cascade chat history.
- [x] Add per-board chat routes:
  - `GET /api/boards/{board_id}/chat`: load persisted chat messages.
  - `POST /api/boards/{board_id}/chat`: call AI with rich card schema, persist user + assistant turns, apply optimistic-concurrency board update if returned.
  - `DELETE /api/boards/{board_id}/chat`: clear board chat history.
- [x] Keep `/api/board` and `/api/chat` backward-compatible against the user's primary board.
- [x] Update `backend/app/ai.py` prompt to document card `priority`, `dueDate`, `tags`, `assignee`, and `checklist`.

#### Tests & Success Criteria
- `backend/tests/test_boards.py` and updated `test_chat.py` verify multi-board isolation, ownership enforcement, templates, rich card persistence, and persistent per-board chat history.

---

### Part 14: Frontend Multi-Board Workspace & User Management UI
Upgrade the Next.js frontend with registration, account/admin management, and multi-board switching.

#### Substeps
- [x] Update `frontend/src/lib/kanban.ts` and `frontend/src/lib/api.ts` with `UserProfile`, `BoardSummary`, `BoardDetail`, rich `Card` fields, filter/analytics helpers, and all Phase 2 API calls.
- [x] Upgrade `LoginForm.tsx` with Sign In and Create Account mode tabs.
- [x] Create `BoardSwitcher.tsx` for switching boards, creating blank/starter boards, renaming/editing board description, and deleting boards.
- [x] Create `AccountModal.tsx` with Profile settings, Change Password, Account Deletion, and (for admins) a Users management tab.

#### Tests & Success Criteria
- Unit tests cover registration, account profile/password updates, admin user CRUD, and multi-board create/switch/rename/delete flows.

---

### Part 15: Rich Card Editor, Filters, Analytics & Persistent Per-Board AI Chat UI
Add comprehensive project management capabilities directly to the Kanban workspace.

#### Substeps
- [x] Upgrade `KanbanCard.tsx`, `KanbanCardPreview.tsx`, and `NewCardForm.tsx` to display and create cards with priority badges, due dates (with overdue indicator), tags, assignee, and checklist completion counts.
- [x] Create `CardDetailModal.tsx` for editing card title, details, priority, due date, assignee, tags, and interactive subtasks/checklist items.
- [x] Add board toolbar with search input, priority filter, tag filter, overdue filter, and project completion progress metrics.
- [x] Update `ChatSidebar.tsx` to load and persist messages per active `boardId`, reload history on board switch, and allow clearing chat history.

#### Tests & Success Criteria
- Unit tests cover rich card display/editing, checklist toggling, search/priority/tag/overdue filtering, progress metrics, and per-board chat loading/clearing.

---

### Part 16: Full Coverage, Integration & E2E Verification
Establish strong test coverage across backend and frontend, plus full-stack integration and Playwright E2E tests.

#### Substeps
- [x] Add `pytest-cov` to `backend/pyproject.toml` and verify >= 90% backend line coverage.
- [x] Add `backend/tests/test_integration.py` covering end-to-end multi-user, multi-board, rich card, migration, and AI chat workflows.
- [x] Run Vitest coverage (`npm --prefix frontend run test:coverage`) and verify strong frontend coverage across `src/lib/` and `src/components/`.
- [x] Expand `frontend/tests/kanban.spec.ts` Playwright E2E suite for registration, multi-board management, rich card editing/filtering, account/user management, and per-board AI chat persistence.
- [x] Build static frontend (`npm --prefix frontend run build`) and run full backend, frontend unit + coverage, and Playwright E2E suites.
- [x] Update `backend/AGENTS.md`, `frontend/AGENTS.md`, and `README.md`.

#### Tests & Success Criteria
- All backend unit & integration tests pass with >= 90% coverage.
- All frontend unit tests pass with strong coverage and clean production build.
- All Playwright E2E tests pass against the FastAPI server serving the built static frontend.
