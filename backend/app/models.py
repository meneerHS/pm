from typing import Literal
from pydantic import BaseModel, Field, model_validator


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
        for key, card in self.cards.items():
            if card.id != key:
                raise ValueError(f"Card key '{key}' does not match card.id '{card.id}'")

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

        return self


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)


class AIResponse(BaseModel):
    message: str
    board: BoardData | None = None
