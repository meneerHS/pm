from contextlib import asynccontextmanager
import os
from pathlib import Path
from typing import AsyncIterator
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from app.ai import chat_with_ai, check_ai_connectivity
from app.auth import RateLimiter, get_current_user, router as auth_router
from app.db import get_board_for_user, init_db, update_board_for_user
from app.models import AIResponse, BoardData, ChatRequest, validate_fixed_columns

CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'; "
    "object-src 'none'"
)

chat_rate_limiter = RateLimiter(max_requests=20, window_seconds=60)
ai_test_rate_limiter = RateLimiter(max_requests=5, window_seconds=60)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


_enable_docs = os.environ.get("ENABLE_API_DOCS", "").lower() in ("1", "true", "yes")
app = FastAPI(
    title="Project Management MVP",
    lifespan=lifespan,
    docs_url="/docs" if _enable_docs else None,
    redoc_url="/redoc" if _enable_docs else None,
    openapi_url="/openapi.json" if _enable_docs else None,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Content-Security-Policy"] = CSP_POLICY
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/board", response_model=BoardData)
def get_board(username: str = Depends(get_current_user)) -> BoardData:
    try:
        return get_board_for_user(username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@app.put("/api/board", response_model=BoardData)
def save_board(
    board: BoardData,
    username: str = Depends(get_current_user),
) -> BoardData:
    try:
        validate_fixed_columns(board)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        return update_board_for_user(username, board)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@app.post("/api/ai/test")
async def ai_connectivity_test(
    username: str = Depends(get_current_user),
) -> dict[str, str]:
    ai_test_rate_limiter.hit(f"ai_test:{username}")
    return {"response": await check_ai_connectivity()}


@app.post("/api/chat", response_model=AIResponse)
async def chat_endpoint(
    payload: ChatRequest,
    username: str = Depends(get_current_user),
) -> AIResponse:
    chat_rate_limiter.hit(f"chat:{username}")
    try:
        current_board = get_board_for_user(username)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc

    board_snapshot = current_board.model_dump_json()
    ai_response = await chat_with_ai(
        board=current_board,
        message=payload.message,
        history=payload.history,
    )
    if ai_response.board is not None:
        latest_board = get_board_for_user(username)
        if latest_board.model_dump_json() != board_snapshot:
            raise HTTPException(
                status_code=409,
                detail="Board was modified while AI was processing; please retry.",
            )
        saved_board = update_board_for_user(username, ai_response.board)
        return AIResponse(message=ai_response.message, board=saved_board)
    return ai_response


base_dir = Path(__file__).resolve().parent.parent
frontend_out_dir = base_dir.parent / "frontend" / "out"
static_dir = frontend_out_dir if frontend_out_dir.exists() else base_dir / "static"

if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
