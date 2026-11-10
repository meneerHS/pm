# High-Level Design Document

## 1. System Overview

The Project Management MVP is a single-container web application that combines a static Next.js frontend with a Python FastAPI backend, backed by a local SQLite database and integrated with OpenRouter (`openai/gpt-oss-120b`) for AI-driven Kanban board management.

### Why a Single Container Serving Static Next.js + FastAPI?
Instead of running two separate servers (Node.js for the frontend and Uvicorn for the backend) and configuring CORS or a reverse proxy, we configure Next.js with `output: "export"`. During the Docker build:
1. A Node.js build stage compiles the React/Next.js frontend into static HTML/CSS/JS files.
2. Those static files are copied into the Python runtime image under `/app/static`.
3. FastAPI serves all `/api/*` endpoints first, and mounts `/app/static` at `/` to serve the UI from the same origin (`http://localhost:8000`).

Because the frontend and backend share the exact same origin (`http://localhost:8000`), browser requests to `/api/*` do not require CORS preflight requests and session cookies work seamlessly.

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    subgraph Host["Host Machine"]
        Browser["Web Browser (React UI)"]
        EnvFile[".env (OPENROUTER_API_KEY)"]
        HostData["./data/pm.db (Host Volume)"]
    end

    subgraph Container["Docker Container (Port 8000)"]
        subgraph FastAPI["FastAPI Server (Uvicorn)"]
            StaticMount["Static Files Mount (/)"]
            AuthRouter["Auth Routes (/api/auth/*)"]
            BoardRouter["Board Routes (/api/board)"]
            ChatRouter["AI Chat Route (/api/chat)"]
        end
        SQLite[("SQLite DB (/app/data/pm.db)")]
    end

    subgraph External["External Service"]
        OpenRouter["OpenRouter API (openai/gpt-oss-120b)"]
    end

    Browser -->|"GET / (HTML, JS, CSS)"| StaticMount
    Browser -->|"POST /api/auth/login, logout"| AuthRouter
    Browser -->|"GET, PUT /api/board"| BoardRouter
    Browser -->|"POST /api/chat"| ChatRouter

    AuthRouter -->|"Verify User"| SQLite
    BoardRouter -->|"Read / Write JSON"| SQLite
    ChatRouter -->|"Read / Update Board"| SQLite
    ChatRouter -->|"HTTPS + Structured Output Schema"| OpenRouter

    EnvFile -.->|"Injected at Runtime"| Container
    HostData <-->|"Bind Mount"| SQLite
```

---

## 3. Multi-Stage Docker Build Flow (Part 2 & Part 3)

In Part 2, the container builds the Python backend and serves a static `index.html`. In Part 3, we add Stage 1 (`frontend-builder`) so the final image only contains Python, `uv`, the backend code, and the compiled static frontend assets (no `node_modules` in the final image).

```mermaid
flowchart TD
    subgraph Stage1["Stage 1: Frontend Builder (node:22-alpine)"]
        F1["Copy frontend/package*.json"] --> F2["npm ci"]
        F2 --> F3["Copy frontend/ source"]
        F3 --> F4["npm run build (Next.js static export)"]
        F4 --> F5["Output: /frontend/out"]
    end

    subgraph Stage2["Stage 2: Runtime Image (python:3.12-slim + uv)"]
        B1["Copy backend/pyproject.toml"] --> B2["uv sync (Install Python deps)"]
        B2 --> B3["Copy backend/app source"]
        F5 -->|"COPY --from=frontend-builder"| B4["/app/static"]
        B3 --> B5["Run uvicorn app.main:app --port 8000"]
        B4 --> B5
    end
```

---

## 4. Request Lifecycle & Sequence Diagrams

### 4.1 Authentication & Kanban Persistence Flow (Parts 4, 6, 7)

```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js Client (Browser)
    participant API as FastAPI Backend
    participant DB as SQLite (pm.db)

    User->>UI: Opens http://localhost:8000/
    UI->>API: GET /api/auth/me
    API-->>UI: 401 Unauthorized
    UI-->>User: Renders LoginForm

    User->>UI: Submits "user" / "password"
    UI->>API: POST /api/auth/login
    API->>DB: SELECT * FROM users WHERE username = 'user'
    DB-->>API: User record matches
    API-->>UI: 200 OK + Set-Cookie (session)

    UI->>API: GET /api/board (with session cookie)
    API->>DB: SELECT board_json FROM boards WHERE user_id = 1
    DB-->>API: BoardData JSON (columns + cards)
    API-->>UI: 200 OK (BoardData JSON)
    UI-->>User: Renders KanbanBoard

    User->>UI: Drags card / edits card / renames column
    UI->>UI: Optimistically updates React state
    UI->>API: PUT /api/board (full updated BoardData JSON)
    API->>DB: UPDATE boards SET board_json = ? WHERE user_id = 1
    DB-->>API: Commit OK
    API-->>UI: 200 OK
```

### 4.2 AI Chat & Structured Output Flow (Parts 8, 9, 10)

When the user sends a message in the AI sidebar, the backend sends both the conversation history and the current Kanban board JSON to OpenRouter, requesting a **Structured Output** conforming to a strict JSON schema (`message` + optional `board`).

```mermaid
sequenceDiagram
    actor User
    participant Sidebar as ChatSidebar (React)
    participant Board as KanbanBoard State
    participant API as FastAPI (/api/chat)
    participant DB as SQLite (pm.db)
    participant LLM as OpenRouter (openai/gpt-oss-120b)

    User->>Sidebar: "Move 'Align roadmap themes' to Review"
    Sidebar->>API: POST /api/chat {message, history}
    API->>DB: Load current BoardData JSON for user
    DB-->>API: Current BoardData

    API->>LLM: Chat Completion Request (System Prompt + Current Board JSON + History + JSON Schema)
    LLM-->>API: Structured JSON {message: "Moved to Review.", board: UpdatedBoardData}

    API->>API: Validate response with Pydantic (AIResponse)
    alt board is not null
        API->>DB: Save UpdatedBoardData to boards table
    end

    API-->>Sidebar: 200 OK {message: "Moved to Review.", board: UpdatedBoardData}
    Sidebar->>Sidebar: Append assistant reply to chat
    alt board is returned
        Sidebar->>Board: setBoard(response.board)
        Board-->>User: Kanban UI updates immediately
    end
```

---

## 5. Data Model Overview (Parts 5 & 6)

Even though the MVP has a single hardcoded login (`user` / `password`) and one board per user, the SQLite schema separates `users` and `boards` with a foreign key relationship so the application can support multiple users in the future without schema rewrites.

```mermaid
erDiagram
    USERS ||--o| BOARDS : "owns"
    USERS {
        int id PK
        string username UK
        string password
        string created_at
    }
    BOARDS {
        int id PK
        int user_id FK
        string board_json "Serialized BoardData (columns & cards)"
        string updated_at
    }
```

### Why Store the Board as a JSON Document in SQLite?
- **Simplicity**: A Kanban board has a small, bounded size (5 columns and dozens of cards) that is always loaded and rendered as a unit.
- **Atomic Reordering**: Moving a card between columns or reordering cards updates `cardIds` arrays in place without complex multi-row index shifting in SQL.
- **Direct AI Compatibility**: The exact same `BoardData` JSON structure is used by the React frontend, the FastAPI Pydantic models, the SQLite `board_json` column, and the OpenRouter Structured Output schema.
