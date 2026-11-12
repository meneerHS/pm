from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator
from fastapi import Depends, FastAPI
from fastapi.staticfiles import StaticFiles
from app.ai import test_ai_connectivity
from app.auth import get_current_user, router as auth_router
from app.db import get_board_for_user, init_db, update_board_for_user
from app.models import BoardData


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(title="Project Management MVP", lifespan=lifespan)

app.include_router(auth_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/board", response_model=BoardData)
def get_board(username: str = Depends(get_current_user)) -> BoardData:
    return get_board_for_user(username)


@app.put("/api/board", response_model=BoardData)
def save_board(
    board: BoardData,
    username: str = Depends(get_current_user),
) -> BoardData:
    return update_board_for_user(username, board)


@app.post("/api/ai/test")
def ai_connectivity_test(
    _: str = Depends(get_current_user),
) -> dict[str, str]:
    return {"response": test_ai_connectivity()}


base_dir = Path(__file__).resolve().parent.parent
frontend_out_dir = base_dir.parent / "frontend" / "out"
static_dir = frontend_out_dir if frontend_out_dir.exists() else base_dir / "static"

if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
