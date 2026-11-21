from pathlib import Path
import pytest
from app.auth import login_rate_limiter, register_rate_limiter
from app.boards import chat_rate_limiter
from app.main import ai_test_rate_limiter


@pytest.fixture(autouse=True)
def isolated_database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_file = tmp_path / "test_pm.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    login_rate_limiter.clear()
    register_rate_limiter.clear()
    chat_rate_limiter.clear()
    ai_test_rate_limiter.clear()
    return db_file
