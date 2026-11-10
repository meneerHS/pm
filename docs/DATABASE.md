# Database Design (`docs/DATABASE.md`)

## 1. Overview & Goals
- **Database Engine**: Local SQLite (`sqlite3` from the Python standard library; no external database server or ORM overhead required).
- **Database File Location**:
  - Default runtime path: `/app/data/pm.db` inside the Docker container (mounted from `./data/pm.db` on the host machine so data persists across container restarts).
  - Fallback local dev path: `data/pm.db` relative to the project root.
  - Configurable via the `DATABASE_PATH` environment variable so unit tests can use an isolated temporary SQLite file (`tmp_path / "test_pm.db"`).
- **Multi-User Ready, MVP Simple**:
  - For the MVP, there is one seeded user (`username = "user"`, `password = "password"`) and one Kanban board per user.
  - Separating `users` and `boards` into two tables with a foreign key (`boards.user_id -> users.id`) allows adding more users in the future without changing the schema.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| BOARDS : "has one (MVP)"
    USERS {
        INTEGER id PK "PRIMARY KEY AUTOINCREMENT"
        TEXT username UK "UNIQUE NOT NULL"
        TEXT password "NOT NULL"
        TEXT created_at "ISO-8601 UTC timestamp"
    }
    BOARDS {
        INTEGER id PK "PRIMARY KEY AUTOINCREMENT"
        INTEGER user_id FK "UNIQUE NOT NULL REFERENCES users(id)"
        TEXT board_json "NOT NULL (Serialized BoardData JSON)"
        TEXT updated_at "ISO-8601 UTC timestamp"
    }
```

---

## 3. SQL Schema (DDL)

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL,
    board_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
```

---

## 4. `board_json` Document Structure

The `boards.board_json` column stores the Kanban board as a serialized JSON string matching the frontend's `BoardData` TypeScript type (`frontend/src/lib/kanban.ts`) and the backend's Pydantic `BoardData` model:

```json
{
  "columns": [
    {
      "id": "col-backlog",
      "title": "Backlog",
      "cardIds": ["card-1", "card-2"]
    },
    {
      "id": "col-discovery",
      "title": "Discovery",
      "cardIds": ["card-3"]
    },
    {
      "id": "col-progress",
      "title": "In Progress",
      "cardIds": ["card-4", "card-5"]
    },
    {
      "id": "col-review",
      "title": "Review",
      "cardIds": ["card-6"]
    },
    {
      "id": "col-done",
      "title": "Done",
      "cardIds": ["card-7", "card-8"]
    }
  ],
  "cards": {
    "card-1": {
      "id": "card-1",
      "title": "Align roadmap themes",
      "details": "Draft quarterly themes with impact statements and metrics."
    }
  }
}
```

### Why Store the Board as a Single JSON Column?
1. **Atomic Ordering & Drag-and-Drop**: Card order within each column is represented by the `cardIds` array. Moving or reordering a card updates that array in a single atomic `UPDATE` statement without shifting integer position columns across multiple rows.
2. **Zero Impedance Mismatch**: The exact same JSON shape is used by React state, FastAPI Pydantic validation, SQLite storage, and OpenRouter Structured Outputs in Part 9.
3. **Bounded Payload**: A single project board has 5 columns and a modest number of cards, making a single-row JSON read/write sub-millisecond in SQLite.

---

## 5. Initialization & Seeding Strategy

When the backend starts (or when `init_db()` is called):
1. Ensure the parent directory of `DATABASE_PATH` exists (`Path(db_path).parent.mkdir(parents=True, exist_ok=True)`).
2. Connect to SQLite and execute the `CREATE TABLE IF NOT EXISTS` statements for `users` and `boards`.
3. Check if `username = 'user'` exists in `users`:
   - If not, insert the default user (`username = 'user'`, `password = 'password'`) and insert their initial board row in `boards` populated with the default 5-column, 8-card `INITIAL_BOARD_DATA` JSON.
4. When a user reads or updates their board (`GET /api/board` or `PUT /api/board` in Part 6):
   - `GET /api/board` looks up the user's board row by `username` and parses `board_json`.
   - `PUT /api/board` validates the incoming `BoardData` payload with Pydantic and updates `board_json` and `updated_at` for that user.
