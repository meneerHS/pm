from contextlib import contextmanager
from datetime import date, datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import time
from typing import Iterator
from app.models import (
    AdminUserView,
    BoardData,
    BoardDetail,
    BoardSummary,
    ChatMessage,
    StoredChatMessage,
    UserProfile,
    UserRole,
)

DEFAULT_BOARD_NAME = "Product Roadmap"
DEFAULT_BOARD_DESCRIPTION = "Core roadmap tasks across discovery, delivery, and review."

INITIAL_BOARD_DATA: dict = {
    "columns": [
        {"id": "col-backlog", "title": "Backlog", "cardIds": ["card-1", "card-2"]},
        {"id": "col-discovery", "title": "Discovery", "cardIds": ["card-3"]},
        {"id": "col-progress", "title": "In Progress", "cardIds": ["card-4", "card-5"]},
        {"id": "col-review", "title": "Review", "cardIds": ["card-6"]},
        {"id": "col-done", "title": "Done", "cardIds": ["card-7", "card-8"]},
    ],
    "cards": {
        "card-1": {
            "id": "card-1",
            "title": "Align roadmap themes",
            "details": "Draft quarterly themes with impact statements and metrics.",
            "priority": "high",
            "dueDate": None,
            "tags": ["strategy", "q4"],
            "assignee": "Alex",
            "checklist": [
                {"id": "chk-1", "text": "Synthesize leadership priorities", "done": True},
                {"id": "chk-2", "text": "Share KPI targets", "done": False},
            ],
        },
        "card-2": {
            "id": "card-2",
            "title": "Gather customer signals",
            "details": "Review support tags, sales notes, and churn feedback.",
            "priority": "medium",
            "dueDate": None,
            "tags": ["research"],
            "assignee": "Maya",
            "checklist": [],
        },
        "card-3": {
            "id": "card-3",
            "title": "Prototype analytics view",
            "details": "Sketch initial dashboard layout and key drill-downs.",
            "priority": "medium",
            "dueDate": None,
            "tags": ["design", "analytics"],
            "assignee": "Liam",
            "checklist": [],
        },
        "card-4": {
            "id": "card-4",
            "title": "Refine status language",
            "details": "Standardize column labels and tone across the board.",
            "priority": "low",
            "dueDate": None,
            "tags": ["ux"],
            "assignee": "Maya",
            "checklist": [],
        },
        "card-5": {
            "id": "card-5",
            "title": "Design card layout",
            "details": "Add hierarchy and spacing for scanning dense lists.",
            "priority": "high",
            "dueDate": None,
            "tags": ["design"],
            "assignee": "Liam",
            "checklist": [
                {"id": "chk-3", "text": "Review contrast tokens", "done": True},
                {"id": "chk-4", "text": "Finalize badge spacing", "done": False},
            ],
        },
        "card-6": {
            "id": "card-6",
            "title": "QA micro-interactions",
            "details": "Verify hover, focus, and loading states.",
            "priority": "urgent",
            "dueDate": None,
            "tags": ["qa"],
            "assignee": "Alex",
            "checklist": [],
        },
        "card-7": {
            "id": "card-7",
            "title": "Ship marketing page",
            "details": "Final copy approved and asset pack delivered.",
            "priority": "medium",
            "dueDate": None,
            "tags": ["launch"],
            "assignee": "Alex",
            "checklist": [],
        },
        "card-8": {
            "id": "card-8",
            "title": "Close onboarding sprint",
            "details": "Document release notes and share internally.",
            "priority": "low",
            "dueDate": None,
            "tags": ["ops"],
            "assignee": "Maya",
            "checklist": [],
        },
    },
}

BLANK_BOARD_DATA: dict = {
    "columns": [
        {"id": "col-backlog", "title": "Backlog", "cardIds": []},
        {"id": "col-discovery", "title": "Discovery", "cardIds": []},
        {"id": "col-progress", "title": "In Progress", "cardIds": []},
        {"id": "col-review", "title": "Review", "cardIds": []},
        {"id": "col-done", "title": "Done", "cardIds": []},
    ],
    "cards": {},
}

EXPECTED_COLUMN_IDS: list[str] = [col["id"] for col in INITIAL_BOARD_DATA["columns"]]

_initialized_dbs: set[Path] = set()


def get_db_path() -> Path:
    env_path = os.environ.get("DATABASE_PATH")
    if env_path:
        return Path(env_path)
    return Path(__file__).resolve().parent.parent.parent / "data" / "pm.db"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt or secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=2**14,
        r=8,
        p=1,
    )
    return f"scrypt${salt_bytes.hex()}${derived.hex()}"


def _verify_password(password: str, stored: str) -> tuple[bool, bool]:
    if stored.startswith("scrypt$"):
        parts = stored.split("$")
        if len(parts) != 3:
            return False, False
        try:
            salt = bytes.fromhex(parts[1])
            expected = bytes.fromhex(parts[2])
        except ValueError:
            return False, False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=2**14,
            r=8,
            p=1,
        )
        return hmac.compare_digest(derived, expected), False
    return hmac.compare_digest(stored.encode("utf-8"), password.encode("utf-8")), True


@contextmanager
def get_connection(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    target = db_path or get_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA journal_mode = WAL;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def _migrate_tables(conn: sqlite3.Connection) -> None:
    user_cols = {
        row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
    }
    if "display_name" not in user_cols:
        conn.execute(
            "ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''"
        )
    if "email" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''")
    if "role" not in user_cols:
        conn.execute(
            "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'"
        )
        conn.execute(
            "UPDATE users SET role = 'admin', display_name = CASE WHEN display_name = '' THEN 'Workspace Admin' ELSE display_name END WHERE username = 'user'"
        )

    board_cols = {
        row["name"] for row in conn.execute("PRAGMA table_info(boards)").fetchall()
    }
    ddl_row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'boards'"
    ).fetchone()
    ddl_sql = (ddl_row["sql"] or "") if ddl_row else ""
    needs_board_rebuild = (
        "name" not in board_cols
        or "description" not in board_cols
        or "created_at" not in board_cols
        or "UNIQUE" in ddl_sql.upper()
    )
    if needs_board_rebuild:
        conn.execute(
            """
            CREATE TABLE boards_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                board_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )
        name_expr = "name" if "name" in board_cols else f"'{DEFAULT_BOARD_NAME}'"
        desc_expr = "description" if "description" in board_cols else "''"
        created_expr = "created_at" if "created_at" in board_cols else "updated_at"
        conn.execute(
            f"""
            INSERT INTO boards_new (id, user_id, name, description, board_json, created_at, updated_at)
            SELECT id, user_id, {name_expr}, {desc_expr}, board_json, {created_expr}, updated_at
            FROM boards;
            """
        )
        conn.execute("DROP TABLE boards;")
        conn.execute("ALTER TABLE boards_new RENAME TO boards;")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_boards_user_id ON boards (user_id);"
        )


def _create_tables(target: Path) -> None:
    with get_connection(target) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL DEFAULT 'member',
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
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
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                board_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS revoked_tokens (
                jti TEXT PRIMARY KEY,
                expires_at INTEGER NOT NULL
            );
            """
        )
        _migrate_tables(conn)
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_boards_user_id ON boards (user_id);"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_chat_messages_board_id ON chat_messages (board_id, id);"
        )


def init_db(db_path: Path | None = None) -> None:
    target = (db_path or get_db_path()).resolve()
    _create_tables(target)
    ensure_user_with_board(
        "user",
        "password",
        display_name="Workspace Admin",
        role="admin",
        db_path=target,
    )
    _initialized_dbs.add(target)


def _ensure_initialized(db_path: Path | None = None) -> Path:
    target = (db_path or get_db_path()).resolve()
    if target not in _initialized_dbs or not target.exists():
        init_db(target)
    return target


def _row_to_user_profile(row: sqlite3.Row) -> UserProfile:
    return UserProfile(
        id=int(row["id"]),
        username=str(row["username"]),
        display_name=str(row["display_name"] or ""),
        email=str(row["email"] or ""),
        role=row["role"],
        created_at=str(row["created_at"]),
    )


def _compute_board_counts(board_data: BoardData) -> tuple[int, int, int]:
    total = len(board_data.cards)
    done_ids: set[str] = set()
    if board_data.columns:
        done_col = next(
            (col for col in board_data.columns if col.id == "col-done"),
            board_data.columns[-1],
        )
        done_ids = set(done_col.cardIds)
    today = date.today().isoformat()
    overdue = sum(
        1
        for card_id, card in board_data.cards.items()
        if card.dueDate is not None and card.dueDate < today and card_id not in done_ids
    )
    return total, len(done_ids), overdue


def _row_to_board_detail(row: sqlite3.Row) -> BoardDetail:
    data = BoardData.model_validate_json(row["board_json"])
    card_count, done_count, overdue_count = _compute_board_counts(data)
    return BoardDetail(
        id=int(row["id"]),
        name=str(row["name"]),
        description=str(row["description"] or ""),
        card_count=card_count,
        done_count=done_count,
        overdue_count=overdue_count,
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
        data=data,
    )


def _row_to_board_summary(row: sqlite3.Row) -> BoardSummary:
    detail = _row_to_board_detail(row)
    return BoardSummary(
        id=detail.id,
        name=detail.name,
        description=detail.description,
        card_count=detail.card_count,
        done_count=detail.done_count,
        overdue_count=detail.overdue_count,
        created_at=detail.created_at,
        updated_at=detail.updated_at,
    )


def ensure_user_with_board(
    username: str,
    password: str,
    display_name: str = "",
    email: str = "",
    role: UserRole = "member",
    db_path: Path | None = None,
) -> int:
    target = db_path or get_db_path()
    _create_tables(target)
    now = _now_iso()
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT id FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        if row is None:
            cursor = conn.execute(
                """
                INSERT INTO users (username, password, display_name, email, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (username, _hash_password(password), display_name, email, role, now),
            )
            user_id = int(cursor.lastrowid)
        else:
            user_id = int(row["id"])

        board_row = conn.execute(
            "SELECT id FROM boards WHERE user_id = ? LIMIT 1",
            (user_id,),
        ).fetchone()
        if board_row is None:
            conn.execute(
                """
                INSERT INTO boards (user_id, name, description, board_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    DEFAULT_BOARD_NAME,
                    DEFAULT_BOARD_DESCRIPTION,
                    json.dumps(INITIAL_BOARD_DATA),
                    now,
                    now,
                ),
            )
        return user_id


def create_user(
    username: str,
    password: str,
    display_name: str = "",
    email: str = "",
    role: UserRole = "member",
    create_starter_board: bool = True,
    db_path: Path | None = None,
) -> UserProfile:
    target = _ensure_initialized(db_path)
    now = _now_iso()
    with get_connection(target) as conn:
        try:
            cursor = conn.execute(
                """
                INSERT INTO users (username, password, display_name, email, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (username, _hash_password(password), display_name, email, role, now),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"Username '{username}' is already taken") from exc
        user_id = int(cursor.lastrowid)
        if create_starter_board:
            conn.execute(
                """
                INSERT INTO boards (user_id, name, description, board_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    DEFAULT_BOARD_NAME,
                    DEFAULT_BOARD_DESCRIPTION,
                    json.dumps(INITIAL_BOARD_DATA),
                    now,
                    now,
                ),
            )
        row = conn.execute(
            "SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        assert row is not None
        return _row_to_user_profile(row)


def get_user_by_username(
    username: str,
    db_path: Path | None = None,
) -> UserProfile | None:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT id, username, display_name, email, role, created_at FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        return _row_to_user_profile(row) if row is not None else None


def get_user_by_id(
    user_id: int,
    db_path: Path | None = None,
) -> UserProfile | None:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        return _row_to_user_profile(row) if row is not None else None


def list_users(db_path: Path | None = None) -> list[AdminUserView]:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        rows = conn.execute(
            """
            SELECT
                u.id,
                u.username,
                u.display_name,
                u.email,
                u.role,
                u.created_at,
                COUNT(b.id) AS board_count
            FROM users u
            LEFT JOIN boards b ON b.user_id = u.id
            GROUP BY u.id
            ORDER BY u.id ASC
            """
        ).fetchall()
        return [
            AdminUserView(
                id=int(row["id"]),
                username=str(row["username"]),
                display_name=str(row["display_name"] or ""),
                email=str(row["email"] or ""),
                role=row["role"],
                created_at=str(row["created_at"]),
                board_count=int(row["board_count"]),
            )
            for row in rows
        ]


def count_admins(db_path: Path | None = None) -> int:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'"
        ).fetchone()
        return int(row["cnt"]) if row is not None else 0


def update_user(
    user_id: int,
    display_name: str | None = None,
    email: str | None = None,
    role: UserRole | None = None,
    password: str | None = None,
    db_path: Path | None = None,
) -> UserProfile:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        existing = conn.execute(
            "SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if existing is None:
            raise KeyError(f"User {user_id} not found")

        next_display_name = (
            display_name if display_name is not None else str(existing["display_name"] or "")
        )
        next_email = email if email is not None else str(existing["email"] or "")
        next_role = role if role is not None else str(existing["role"])

        if password is not None:
            conn.execute(
                """
                UPDATE users
                SET display_name = ?, email = ?, role = ?, password = ?
                WHERE id = ?
                """,
                (next_display_name, next_email, next_role, _hash_password(password), user_id),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET display_name = ?, email = ?, role = ?
                WHERE id = ?
                """,
                (next_display_name, next_email, next_role, user_id),
            )

        updated = conn.execute(
            "SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        assert updated is not None
        return _row_to_user_profile(updated)


def delete_user(user_id: int, db_path: Path | None = None) -> None:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        cursor = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        if cursor.rowcount == 0:
            raise KeyError(f"User {user_id} not found")


def verify_user_credentials(
    username: str,
    password: str,
    db_path: Path | None = None,
) -> bool:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT id, password FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        if row is None:
            return False
        valid, needs_upgrade = _verify_password(password, str(row["password"]))
        if valid and needs_upgrade:
            conn.execute(
                "UPDATE users SET password = ? WHERE id = ?",
                (_hash_password(password), int(row["id"])),
            )
        return valid


def revoke_token(jti: str, expires_at: int, db_path: Path | None = None) -> None:
    target = _ensure_initialized(db_path)
    now = int(time.time())
    with get_connection(target) as conn:
        conn.execute("DELETE FROM revoked_tokens WHERE expires_at <= ?", (now,))
        conn.execute(
            "INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)",
            (jti, expires_at),
        )


def is_token_revoked(jti: str, db_path: Path | None = None) -> bool:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT 1 FROM revoked_tokens WHERE jti = ?",
            (jti,),
        ).fetchone()
        return row is not None


def user_exists(username: str, db_path: Path | None = None) -> bool:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT 1 FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        return row is not None


def _get_user_id(conn: sqlite3.Connection, username: str) -> int:
    row = conn.execute(
        "SELECT id FROM users WHERE username = ?",
        (username,),
    ).fetchone()
    if row is None:
        raise KeyError(f"User '{username}' not found")
    return int(row["id"])


def list_boards_for_user(
    username: str,
    db_path: Path | None = None,
) -> list[BoardSummary]:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        user_id = _get_user_id(conn, username)
        rows = conn.execute(
            """
            SELECT id, name, description, board_json, created_at, updated_at
            FROM boards
            WHERE user_id = ?
            ORDER BY id ASC
            """,
            (user_id,),
        ).fetchall()
        return [_row_to_board_summary(row) for row in rows]


def create_board_for_user(
    username: str,
    name: str,
    description: str = "",
    template: str = "starter",
    db_path: Path | None = None,
) -> BoardDetail:
    target = _ensure_initialized(db_path)
    now = _now_iso()
    seed_data = BLANK_BOARD_DATA if template == "blank" else INITIAL_BOARD_DATA
    with get_connection(target) as conn:
        user_id = _get_user_id(conn, username)
        cursor = conn.execute(
            """
            INSERT INTO boards (user_id, name, description, board_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (user_id, name, description, json.dumps(seed_data), now, now),
        )
        board_id = int(cursor.lastrowid)
        row = conn.execute(
            """
            SELECT id, name, description, board_json, created_at, updated_at
            FROM boards
            WHERE id = ?
            """,
            (board_id,),
        ).fetchone()
        assert row is not None
        return _row_to_board_detail(row)


def get_board_by_id(
    username: str,
    board_id: int,
    db_path: Path | None = None,
) -> BoardDetail:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            """
            SELECT b.id, b.name, b.description, b.board_json, b.created_at, b.updated_at
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ? AND b.id = ?
            """,
            (username, board_id),
        ).fetchone()
        if row is None:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        return _row_to_board_detail(row)


def update_board_meta(
    username: str,
    board_id: int,
    name: str | None = None,
    description: str | None = None,
    db_path: Path | None = None,
) -> BoardDetail:
    target = _ensure_initialized(db_path)
    now = _now_iso()
    with get_connection(target) as conn:
        user_id = _get_user_id(conn, username)
        existing = conn.execute(
            """
            SELECT id, name, description, board_json, created_at, updated_at
            FROM boards
            WHERE id = ? AND user_id = ?
            """,
            (board_id, user_id),
        ).fetchone()
        if existing is None:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        next_name = name if name is not None else str(existing["name"])
        next_desc = description if description is not None else str(existing["description"] or "")
        conn.execute(
            "UPDATE boards SET name = ?, description = ?, updated_at = ? WHERE id = ?",
            (next_name, next_desc, now, board_id),
        )
        updated = conn.execute(
            """
            SELECT id, name, description, board_json, created_at, updated_at
            FROM boards
            WHERE id = ?
            """,
            (board_id,),
        ).fetchone()
        assert updated is not None
        return _row_to_board_detail(updated)


def update_board_data(
    username: str,
    board_id: int,
    board: BoardData,
    db_path: Path | None = None,
) -> BoardDetail:
    target = _ensure_initialized(db_path)
    now = _now_iso()
    with get_connection(target) as conn:
        user_id = _get_user_id(conn, username)
        cursor = conn.execute(
            "UPDATE boards SET board_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
            (board.model_dump_json(), now, board_id, user_id),
        )
        if cursor.rowcount == 0:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        updated = conn.execute(
            """
            SELECT id, name, description, board_json, created_at, updated_at
            FROM boards
            WHERE id = ?
            """,
            (board_id,),
        ).fetchone()
        assert updated is not None
        return _row_to_board_detail(updated)


def delete_board_by_id(
    username: str,
    board_id: int,
    db_path: Path | None = None,
) -> None:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        user_id = _get_user_id(conn, username)
        cursor = conn.execute(
            "DELETE FROM boards WHERE id = ? AND user_id = ?",
            (board_id, user_id),
        )
        if cursor.rowcount == 0:
            raise KeyError(f"Board {board_id} not found for user '{username}'")


def get_primary_board_id(
    username: str,
    db_path: Path | None = None,
) -> int:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            """
            SELECT b.id
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ?
            ORDER BY b.id ASC
            LIMIT 1
            """,
            (username,),
        ).fetchone()
        if row is None:
            raise KeyError(f"No board found for user '{username}'")
        return int(row["id"])


def get_board_for_user(
    username: str,
    db_path: Path | None = None,
) -> BoardData:
    board_id = get_primary_board_id(username, db_path=db_path)
    return get_board_by_id(username, board_id, db_path=db_path).data


def update_board_for_user(
    username: str,
    board: BoardData,
    db_path: Path | None = None,
) -> BoardData:
    board_id = get_primary_board_id(username, db_path=db_path)
    return update_board_data(username, board_id, board, db_path=db_path).data


def list_chat_messages(
    username: str,
    board_id: int,
    limit: int = 50,
    db_path: Path | None = None,
) -> list[StoredChatMessage]:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        owned = conn.execute(
            """
            SELECT b.id
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ? AND b.id = ?
            """,
            (username, board_id),
        ).fetchone()
        if owned is None:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        rows = conn.execute(
            """
            SELECT id, role, content, created_at
            FROM (
                SELECT id, role, content, created_at
                FROM chat_messages
                WHERE board_id = ?
                ORDER BY id DESC
                LIMIT ?
            )
            ORDER BY id ASC
            """,
            (board_id, limit),
        ).fetchall()
        return [
            StoredChatMessage(
                id=int(row["id"]),
                role=row["role"],
                content=str(row["content"]),
                created_at=str(row["created_at"]),
            )
            for row in rows
        ]


def append_chat_messages(
    username: str,
    board_id: int,
    messages: list[ChatMessage],
    db_path: Path | None = None,
) -> list[StoredChatMessage]:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        owned = conn.execute(
            """
            SELECT b.id
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ? AND b.id = ?
            """,
            (username, board_id),
        ).fetchone()
        if owned is None:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        created: list[StoredChatMessage] = []
        for msg in messages:
            now = _now_iso()
            cursor = conn.execute(
                """
                INSERT INTO chat_messages (board_id, role, content, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (board_id, msg.role, msg.content, now),
            )
            created.append(
                StoredChatMessage(
                    id=int(cursor.lastrowid),
                    role=msg.role,
                    content=msg.content,
                    created_at=now,
                )
            )
        return created


def clear_chat_messages(
    username: str,
    board_id: int,
    db_path: Path | None = None,
) -> None:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        owned = conn.execute(
            """
            SELECT b.id
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ? AND b.id = ?
            """,
            (username, board_id),
        ).fetchone()
        if owned is None:
            raise KeyError(f"Board {board_id} not found for user '{username}'")
        conn.execute("DELETE FROM chat_messages WHERE board_id = ?", (board_id,))
