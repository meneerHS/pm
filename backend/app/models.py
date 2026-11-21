from datetime import date
import re
from typing import Literal
from pydantic import BaseModel, Field, field_validator, model_validator

EXPECTED_COLUMN_IDS: list[str] = [
    "col-backlog",
    "col-discovery",
    "col-progress",
    "col-review",
    "col-done",
]

Priority = Literal["low", "medium", "high", "urgent"]
UserRole = Literal["admin", "member"]

_USERNAME_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,40}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_optional_email(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if cleaned and not _EMAIL_RE.match(cleaned):
        raise ValueError("Invalid email address")
    return cleaned


class ChecklistItem(BaseModel):
    id: str
    text: str
    done: bool = False


class Card(BaseModel):
    id: str
    title: str
    details: str = ""
    priority: Priority = "medium"
    dueDate: str | None = None
    tags: list[str] = Field(default_factory=list)
    assignee: str = ""
    checklist: list[ChecklistItem] = Field(default_factory=list)

    @field_validator("dueDate", mode="before")
    @classmethod
    def normalize_due_date(cls, value: object) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("dueDate must be an ISO date string (YYYY-MM-DD)")
        cleaned = value.strip()
        if not cleaned:
            return None
        try:
            date.fromisoformat(cleaned)
        except ValueError as exc:
            raise ValueError("dueDate must be a valid ISO date (YYYY-MM-DD)") from exc
        return cleaned

    @field_validator("tags", mode="before")
    @classmethod
    def normalize_tags(cls, value: object) -> list[str]:
        if value is None:
            return []
        if not isinstance(value, list):
            raise ValueError("tags must be a list of strings")
        seen: set[str] = set()
        result: list[str] = []
        for raw in value:
            if not isinstance(raw, str):
                raise ValueError("Each tag must be a string")
            tag = raw.strip()
            if not tag:
                continue
            if len(tag) > 30:
                raise ValueError("Each tag cannot exceed 30 characters")
            key = tag.lower()
            if key not in seen:
                seen.add(key)
                result.append(tag)
        if len(result) > 8:
            raise ValueError("Card cannot have more than 8 tags")
        return result


class Column(BaseModel):
    id: str
    title: str
    cardIds: list[str]


class BoardData(BaseModel):
    columns: list[Column]
    cards: dict[str, Card]

    @model_validator(mode="after")
    def validate_board_integrity(self) -> "BoardData":
        if len(self.cards) > 200:
            raise ValueError("Board cannot exceed 200 cards")

        for col in self.columns:
            if not (1 <= len(col.id.strip()) <= 100):
                raise ValueError("Column id must be between 1 and 100 characters")
            if not (1 <= len(col.title.strip()) <= 100):
                raise ValueError(
                    f"Column '{col.id}' title must be between 1 and 100 characters"
                )

        for key, card in self.cards.items():
            if card.id != key:
                raise ValueError(f"Card key '{key}' does not match card.id '{card.id}'")
            if not (1 <= len(card.id.strip()) <= 100):
                raise ValueError("Card id must be between 1 and 100 characters")
            if not (1 <= len(card.title.strip()) <= 200):
                raise ValueError(
                    f"Card '{card.id}' title must be between 1 and 200 characters"
                )
            if len(card.details) > 2000:
                raise ValueError(
                    f"Card '{card.id}' details cannot exceed 2000 characters"
                )
            if len(card.assignee) > 80:
                raise ValueError(
                    f"Card '{card.id}' assignee cannot exceed 80 characters"
                )
            if len(card.checklist) > 20:
                raise ValueError(
                    f"Card '{card.id}' checklist cannot exceed 20 items"
                )
            seen_item_ids: set[str] = set()
            for item in card.checklist:
                if not (1 <= len(item.id.strip()) <= 100):
                    raise ValueError("Checklist item id must be between 1 and 100 characters")
                if not (1 <= len(item.text.strip()) <= 200):
                    raise ValueError("Checklist item text must be between 1 and 200 characters")
                if item.id in seen_item_ids:
                    raise ValueError(
                        f"Card '{card.id}' has duplicate checklist item id '{item.id}'"
                    )
                seen_item_ids.add(item.id)

        seen_card_ids: set[str] = set()
        for col in self.columns:
            for card_id in col.cardIds:
                if card_id not in self.cards:
                    raise ValueError(
                        f"Column '{col.id}' references missing card '{card_id}'"
                    )
                if card_id in seen_card_ids:
                    raise ValueError(
                        f"Card '{card_id}' is assigned to multiple columns"
                    )
                seen_card_ids.add(card_id)

        if len(seen_card_ids) != len(self.cards):
            raise ValueError("All cards must belong to a column")

        return self


def validate_fixed_columns(
    board: BoardData,
    expected_ids: list[str] = EXPECTED_COLUMN_IDS,
) -> None:
    if [col.id for col in board.columns] != expected_ids:
        raise ValueError(
            "Column IDs are fixed and cannot be added, removed, or reordered"
        )


class UserProfile(BaseModel):
    id: int
    username: str
    display_name: str
    email: str
    role: UserRole
    created_at: str


class AdminUserView(UserProfile):
    board_count: int = 0


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(min_length=6, max_length=128)
    display_name: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=120)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        cleaned = value.strip()
        if not _USERNAME_RE.match(cleaned):
            raise ValueError(
                "Username must be 3-40 characters using letters, numbers, '.', '_', or '-'"
            )
        return cleaned

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, value: str) -> str:
        return value.strip()

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _validate_optional_email(value) or ""


class UpdateProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    email: str | None = Field(default=None, max_length=120)

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class AdminCreateUserRequest(RegisterRequest):
    role: UserRole = "member"


class AdminUpdateUserRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    email: str | None = Field(default=None, max_length=120)
    role: UserRole | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)

    @field_validator("display_name")
    @classmethod
    def clean_display_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        return _validate_optional_email(value)


class BoardSummary(BaseModel):
    id: int
    name: str
    description: str
    card_count: int
    done_count: int
    overdue_count: int
    created_at: str
    updated_at: str


class BoardDetail(BoardSummary):
    data: BoardData


class CreateBoardRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=400)
    template: Literal["starter", "blank"] = "starter"

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Board name cannot be blank")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        return value.strip()


class UpdateBoardMetaRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=400)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Board name cannot be blank")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class StoredChatMessage(ChatMessage):
    id: int
    created_at: str


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)


class AIResponse(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    board: BoardData | None = None
