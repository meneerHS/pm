from typing import Literal
from pydantic import BaseModel, Field, model_validator

EXPECTED_COLUMN_IDS: list[str] = [
    "col-backlog",
    "col-discovery",
    "col-progress",
    "col-review",
    "col-done",
]


class Card(BaseModel):
    id: str
    title: str
    details: str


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


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)


class AIResponse(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    board: BoardData | None = None
