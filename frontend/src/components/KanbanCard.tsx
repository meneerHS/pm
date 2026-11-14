import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card } from "@/lib/kanban";

type KanbanCardProps = {
  card: Card;
  onEdit?: (cardId: string, title: string, details: string) => void;
  onDelete: (cardId: string) => void;
  disabled?: boolean;
};

export const KanbanCard = ({
  card,
  onEdit,
  onDelete,
  disabled = false,
}: KanbanCardProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled: isEditing || disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleStartEdit = () => {
    if (disabled) return;
    setTitle(card.title);
    setDetails(card.details);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setTitle(card.title);
    setDetails(card.details);
    setIsEditing(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || !title.trim()) {
      return;
    }
    onEdit?.(card.id, title.trim(), details.trim());
    setIsEditing(false);
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "group relative flex flex-col rounded-2xl border border-[var(--stroke)] bg-white p-4 shadow-[0_4px_12px_rgba(3,33,71,0.05)]",
        "transition-all duration-150 hover:border-[var(--primary-blue)]/40 hover:shadow-[0_10px_24px_rgba(3,33,71,0.1)]",
        !isEditing && !disabled && "cursor-grab active:cursor-grabbing",
        isDragging && "z-10 opacity-60 ring-2 ring-[var(--primary-blue)] shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...(isEditing || disabled ? {} : attributes)}
      {...(isEditing || disabled ? {} : listeners)}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Edit card title"
            placeholder="Card title"
            maxLength={200}
            disabled={disabled}
            className="w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white"
            required
          />
          <textarea
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            aria-label="Edit card details"
            placeholder="Details"
            maxLength={2000}
            rows={3}
            disabled={disabled}
            className="w-full resize-none rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white"
          />
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-[var(--stroke)] px-3 py-1.5 text-xs font-semibold text-[var(--gray-text)] transition hover:border-[var(--navy-dark)]/20 hover:text-[var(--navy-dark)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disabled}
              className="rounded-lg bg-[var(--secondary-purple)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col">
          <div className="mb-2 h-1 w-8 rounded-full bg-[var(--accent-yellow)]/80" />
          <h4 className="break-words font-display text-[15px] font-semibold leading-snug text-[var(--navy-dark)]">
            {card.title}
          </h4>
          <p className="mt-1.5 break-words text-[13px] leading-relaxed text-[var(--gray-text)]">
            {card.details || "No details yet."}
          </p>
          <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-[var(--stroke)] pt-2.5">
            {onEdit && (
              <button
                type="button"
                onClick={handleStartEdit}
                disabled={disabled}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--primary-blue)] transition hover:bg-[var(--primary-blue)]/10 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={`Edit ${card.title}`}
              >
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(card.id)}
              disabled={disabled}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={`Delete ${card.title}`}
            >
              Remove
            </button>
          </div>
        </div>
      )}
    </article>
  );
};
