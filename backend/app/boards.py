from fastapi import APIRouter, Depends, HTTPException, status
from app.ai import chat_with_ai
from app.auth import RateLimiter, get_current_user
from app.db import (
    append_chat_messages,
    clear_chat_messages,
    create_board_for_user,
    delete_board_by_id,
    get_board_by_id,
    list_boards_for_user,
    list_chat_messages,
    update_board_data,
    update_board_meta,
)
from app.models import (
    AIResponse,
    BoardData,
    BoardDetail,
    BoardSummary,
    ChatMessage,
    ChatRequest,
    CreateBoardRequest,
    StoredChatMessage,
    UpdateBoardMetaRequest,
    validate_fixed_columns,
)

router = APIRouter(prefix="/api/boards", tags=["boards"])

chat_rate_limiter = RateLimiter(max_requests=20, window_seconds=60)


async def run_board_chat(
    username: str,
    board_id: int,
    payload: ChatRequest,
    persist_messages: bool = True,
) -> AIResponse:
    chat_rate_limiter.hit(f"chat:{username}")
    try:
        current = get_board_by_id(username, board_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc

    history = payload.history
    if persist_messages and not history:
        stored = list_chat_messages(username, board_id, limit=20)
        history = [ChatMessage(role=m.role, content=m.content) for m in stored]

    board_snapshot = current.data.model_dump_json()
    ai_response = await chat_with_ai(
        board=current.data,
        message=payload.message,
        history=history,
    )

    saved_board: BoardData | None = None
    if ai_response.board is not None:
        latest = get_board_by_id(username, board_id)
        if latest.data.model_dump_json() != board_snapshot:
            raise HTTPException(
                status_code=409,
                detail="Board was modified while AI was processing; please retry.",
            )
        saved_board = update_board_data(username, board_id, ai_response.board).data

    if persist_messages:
        append_chat_messages(
            username,
            board_id,
            [
                ChatMessage(role="user", content=payload.message),
                ChatMessage(role="assistant", content=ai_response.message),
            ],
        )

    if saved_board is not None:
        return AIResponse(message=ai_response.message, board=saved_board)
    return ai_response


@router.get("", response_model=list[BoardSummary])
def list_boards(username: str = Depends(get_current_user)) -> list[BoardSummary]:
    return list_boards_for_user(username)


@router.post("", response_model=BoardDetail, status_code=status.HTTP_201_CREATED)
def create_board(
    payload: CreateBoardRequest,
    username: str = Depends(get_current_user),
) -> BoardDetail:
    return create_board_for_user(
        username=username,
        name=payload.name,
        description=payload.description,
        template=payload.template,
    )


@router.get("/{board_id}", response_model=BoardDetail)
def get_board_detail(
    board_id: int,
    username: str = Depends(get_current_user),
) -> BoardDetail:
    try:
        return get_board_by_id(username, board_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@router.patch("/{board_id}", response_model=BoardDetail)
def patch_board_meta(
    board_id: int,
    payload: UpdateBoardMetaRequest,
    username: str = Depends(get_current_user),
) -> BoardDetail:
    try:
        return update_board_meta(
            username,
            board_id,
            name=payload.name,
            description=payload.description,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@router.put("/{board_id}", response_model=BoardDetail)
def put_board_data(
    board_id: int,
    board: BoardData,
    username: str = Depends(get_current_user),
) -> BoardDetail:
    try:
        validate_fixed_columns(board)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        return update_board_data(username, board_id, board)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@router.delete("/{board_id}")
def delete_board(
    board_id: int,
    username: str = Depends(get_current_user),
) -> dict[str, str]:
    try:
        delete_board_by_id(username, board_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc
    return {"status": "deleted"}


@router.get("/{board_id}/chat", response_model=list[StoredChatMessage])
def get_board_chat(
    board_id: int,
    username: str = Depends(get_current_user),
) -> list[StoredChatMessage]:
    try:
        return list_chat_messages(username, board_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc


@router.post("/{board_id}/chat", response_model=AIResponse)
async def post_board_chat(
    board_id: int,
    payload: ChatRequest,
    username: str = Depends(get_current_user),
) -> AIResponse:
    return await run_board_chat(username, board_id, payload, persist_messages=True)


@router.delete("/{board_id}/chat")
def delete_board_chat(
    board_id: int,
    username: str = Depends(get_current_user),
) -> dict[str, str]:
    try:
        clear_chat_messages(username, board_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Board not found") from exc
    return {"status": "cleared"}
