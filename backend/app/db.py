import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator
from app.models import BoardData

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
        },
        "card-2": {
            "id": "card-2",
            "title": "Gather customer signals",
            "details": "Review support tags, sales notes, and churn feedback.",
        },
        "card-3": {
            "id": "card-3",
            "title": "Prototype analytics view",
            "details": "Sketch initial dashboard layout and key drill-downs.",
        },
        "card-4": {
            "id": "card-4",
            "title": "Refine status language",
            "details": "Standardize column labels and tone across the board.",
        },
        "card-5": {
            "id": "card-5",
            "title": "Design card layout",
            "details": "Add hierarchy and spacing for scanning dense lists.",
        },
        "card-6": {
            "id": "card-6",
            "title": "QA micro-interactions",
            "details": "Verify hover, focus, and loading states.",
        },
        "card-7": {
            "id": "card-7",
            "title": "Ship marketing page",
            "details": "Final copy approved and asset pack delivered.",
        },
        "card-8": {
            "id": "card-8",
            "title": "Close onboarding sprint",
            "details": "Document release notes and share internally.",
        },
    },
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


@contextmanager
def get_connection(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    target = db_path or get_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def _create_tables(target: Path) -> None:
    with get_connection(target) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS boards (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE NOT NULL,
                board_json TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )


def init_db(db_path: Path | None = None) -> None:
    target = (db_path or get_db_path()).resolve()
    _create_tables(target)
    ensure_user_with_board("user", "password", db_path=target)
    _initialized_dbs.add(target)


def _ensure_initialized(db_path: Path | None = None) -> Path:
    target = (db_path or get_db_path()).resolve()
    if target not in _initialized_dbs or not target.exists():
        init_db(target)
    return target


def ensure_user_with_board(
    username: str,
    password: str,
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
                "INSERT INTO users (username, password, created_at) VALUES (?, ?, ?)",
                (username, password, now),
            )
            user_id = int(cursor.lastrowid)
        else:
            user_id = int(row["id"])

        board_row = conn.execute(
            "SELECT id FROM boards WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if board_row is None:
            conn.execute(
                "INSERT INTO boards (user_id, board_json, updated_at) VALUES (?, ?, ?)",
                (user_id, json.dumps(INITIAL_BOARD_DATA), now),
            )
        return user_id


def verify_user_credentials(
    username: str,
    password: str,
    db_path: Path | None = None,
) -> bool:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT password FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        return row is not None and str(row["password"]) == password


def user_exists(username: str, db_path: Path | None = None) -> bool:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            "SELECT 1 FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        return row is not None


def get_board_for_user(
    username: str,
    db_path: Path | None = None,
) -> BoardData:
    target = _ensure_initialized(db_path)
    with get_connection(target) as conn:
        row = conn.execute(
            """
            SELECT b.board_json
            FROM boards b
            JOIN users u ON b.user_id = u.id
            WHERE u.username = ?
            """,
            (username,),
        ).fetchone()
        if row is None:
            raise KeyError(f"No board found for user '{username}'")
        return BoardData.model_validate_json(row["board_json"])


def update_board_for_user(
    username: str,
    board: BoardData,
    db_path: Path | None = None,
) -> BoardData:
    target = _ensure_initialized(db_path)
    now = _now_iso()
    with get_connection(target) as conn:
        user_row = conn.execute(
            "SELECT id FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        if user_row is None:
            raise KeyError(f"User '{username}' not found")
        conn.execute(
            "UPDATE boards SET board_json = ?, updated_at = ? WHERE user_id = ?",
            (board.model_dump_json(), now, int(user_row["id"])),
        )
    return board
