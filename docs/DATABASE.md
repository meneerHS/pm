# Database Design (`docs/DATABASE.md`)

## 1. Overview & Goals
- **Database Engine**: Local SQLite (`sqlite3` from the Python standard library; no external database server or ORM overhead).
- **Database File Location**:
  - Default runtime path: `/app/data/pm.db` inside the Docker container (mounted from `./data/pm.db` on the host).
  - Fallback local dev path: `data/pm.db` relative to the project root.
  - Configurable via `DATABASE_PATH` for isolated testing (`tmp_path / "test_pm.db"`).
- **Multi-User & Multi-Board**:
  - Supports multiple user accounts with roles (`admin`, `member`), profile metadata (`display_name`, `email`), and `scrypt`-hashed passwords.
  - Each user can own zero or more Kanban boards (`boards.user_id -> users.id`).
  - Each board owns a persistent AI chat transcript (`chat_messages.board_id -> boards.id`).
  - Existing MVP databases (`users` without profile/role columns or `boards` with `UNIQUE(user_id)`) are migrated automatically in place on startup without losing data.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BOARDS : "owns many"
    BOARDS ||--o{ CHAT_MESSAGES : "has transcript"
    USERS {
        INTEGER id PK "PRIMARY KEY AUTOINCREMENT"
        TEXT username UK "UNIQUE NOT NULL"
        TEXT password "NOT NULL (scrypt hash)"
        TEXT display_name "NOT NULL DEFAULT ''"
        TEXT email "NOT NULL DEFAULT ''"
        TEXT role "NOT NULL DEFAULT 'member' ('admin' | 'member')"
        TEXT created_at "ISO-8601 UTC timestamp"
    }
    BOARDS {
        INTEGER id PK "PRIMARY KEY AUTOINCREMENT"
        INTEGER user_id FK "NOT NULL REFERENCES users(id) ON DELETE CASCADE"
        TEXT name "NOT NULL"
        TEXT description "NOT NULL DEFAULT ''"
        TEXT board_json "NOT NULL (Serialized BoardData JSON)"
        TEXT created_at "ISO-8601 UTC timestamp"
        TEXT updated_at "ISO-8601 UTC timestamp"
    }
    CHAT_MESSAGES {
        INTEGER id PK "PRIMARY KEY AUTOINCREMENT"
        INTEGER board_id FK "NOT NULL REFERENCES boards(id) ON DELETE CASCADE"
        TEXT role "NOT NULL ('user' | 'assistant')"
        TEXT content "NOT NULL"
        TEXT created_at "ISO-8601 UTC timestamp"
    }
    REVOKED_TOKENS {
        TEXT jti PK "PRIMARY KEY"
        INTEGER expires_at "Unix epoch seconds"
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
    display_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'member',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    board_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_boards_user_id ON boards (user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    board_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_board_id ON chat_messages (board_id, id);

CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);
```

---

## 4. `board_json` Document Structure

Each board stores its columns and rich card data as validated JSON matching `BoardData` (`backend/app/models.py` and `frontend/src/lib/kanban.ts`):

```json
{
  "columns": [
    {
      "id": "col-backlog",
      "title": "Backlog",
      "cardIds": ["card-1"]
    }
  ],
  "cards": {
    "card-1": {
      "id": "card-1",
      "title": "Align roadmap themes",
      "details": "Draft quarterly themes with impact statements and metrics.",
      "priority": "high",
      "dueDate": "2026-12-15",
      "tags": ["strategy", "q4"],
      "assignee": "Alex",
      "checklist": [
        { "id": "chk-1", "text": "Review customer interviews", "done": true },
        { "id": "chk-2", "text": "Publish theme summary", "done": false }
      ]
    }
  }
}
```

All new card fields (`priority`, `dueDate`, `tags`, `assignee`, `checklist`) have clean defaults (`"medium"`, `null`, `[]`, `""`, `[]`), ensuring full backward compatibility with legacy MVP boards.

---

## 5. Initialization, Seeding & Migration

When `init_db()` runs on startup:
1. Ensure parent directory of `DATABASE_PATH` exists and create missing tables.
2. **Legacy `users` migration**: If `display_name`, `email`, or `role` columns are absent, add them via `ALTER TABLE` and promote the seeded `user` account to `role = 'admin'`.
3. **Legacy `boards` migration**: If the existing `boards` table lacks `name` or enforces `UNIQUE(user_id)`, recreate the `boards` table without the unique constraint inside a transaction, preserving all existing rows with `name = 'Product Roadmap'`.
4. **Default Seed**: Ensure the default admin account (`username = 'user'`, `password = 'password'`, `role = 'admin'`) exists with a seeded starter board if the `users` table does not yet have that account.
