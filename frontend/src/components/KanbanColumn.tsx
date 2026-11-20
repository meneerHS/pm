import { useState } from "react";
import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  onRename: (columnId: string, title: string) => void;
  onAddCard: (columnId: string, title: string, details: string) => void;
  onEditCard?: (cardId: string, title: string, details: string) => void;
  onDeleteCard: (columnId: string, cardId: string) => void;
  disabled?: boolean;
};

export const KanbanColumn = ({
  column,
  cards,
  onRename,
  onAddCard,
  onEditCard,
  onDeleteCard,
  disabled = false,
}: KanbanColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({ id: column.id, disabled });
  const [editingTitle, setEditingTitle] = useState<string | null>(null);

  const commitRename = () => {
    if (disabled) {
      setEditingTitle(null);
      return;
    }
    const trimmed = (editingTitle ?? column.title).trim();
    setEditingTitle(null);
    if (trimmed && trimmed !== column.title) {
      onRename(column.id, trimmed);
    }
  };

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-w-[240px] flex-1 flex-col rounded-2xl border border-[var(--stroke)] bg-[#eef2f8]/85 p-3.5 shadow-[0_4px_16px_rgba(3,33,71,0.04)] transition",
        isOver && "bg-[#e6effa] ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-3 border-b border-[var(--stroke)]">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent-yellow)]" />
          <input
            value={editingTitle ?? column.title}
            disabled={disabled}
            onFocus={() => setEditingTitle(column.title)}
            onChange={(event) => setEditingTitle(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                setEditingTitle(null);
                event.currentTarget.blur();
              }
            }}
            maxLength={100}
            className="w-full min-w-0 rounded-lg bg-transparent px-1.5 py-0.5 font-display text-base font-bold text-[var(--navy-dark)] outline-none transition hover:bg-white/60 focus:bg-white focus:ring-1 focus:ring-[var(--primary-blue)] disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Column title"
          />
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[var(--navy-dark)] shadow-2xs">
          {cards.length}
        </span>
      </div>

      <div className="mt-3 flex min-h-[140px] flex-col gap-3">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              onEdit={onEditCard}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
              disabled={disabled}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex min-h-[140px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--stroke)] bg-white/50 px-3 py-6 text-center text-xs font-semibold uppercase tracking-[0.15em] text-[var(--gray-text)]">
            Drop a card here
          </div>
        )}
      </div>

      <NewCardForm
        onAdd={(title, details) => onAddCard(column.id, title, details)}
        disabled={disabled}
      />
    </section>
  );
};
