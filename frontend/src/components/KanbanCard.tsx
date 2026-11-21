import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import {
  isCardOverdue,
  normalizeCard,
  PRIORITY_LABELS,
  type Card,
  type Priority,
} from "@/lib/kanban";

const PRIORITY_STYLES: Record<Priority, string> = {
  urgent: "bg-red-100 text-red-700 border-red-200",
  high: "bg-amber-100 text-amber-800 border-amber-200",
  medium: "bg-[var(--primary-blue)]/10 text-[var(--primary-blue)] border-[var(--primary-blue)]/25",
  low: "bg-[var(--surface)] text-[var(--gray-text)] border-[var(--stroke)]",
};

type KanbanCardProps = {
  card: Card;
  isDoneColumn?: boolean;
  onOpenEdit?: (card: Card) => void;
  onDelete: (cardId: string) => void;
  disabled?: boolean;
};

export const KanbanCard = ({
  card,
  isDoneColumn = false,
  onOpenEdit,
  onDelete,
  disabled = false,
}: KanbanCardProps) => {
  const normalized = normalizeCard(card);
  const overdue = isCardOverdue(normalized, isDoneColumn);
  const completedSubtasks = normalized.checklist.filter((item) => item.done).length;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "group relative flex flex-col rounded-2xl border border-[var(--stroke)] bg-white p-4 shadow-[0_4px_12px_rgba(3,33,71,0.05)]",
        "transition-all duration-150 hover:border-[var(--primary-blue)]/40 hover:shadow-[0_10px_24px_rgba(3,33,71,0.1)]",
        !disabled && "cursor-grab active:cursor-grabbing",
        isDragging &&
          "z-10 opacity-60 ring-2 ring-[var(--primary-blue)] shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...(disabled ? {} : attributes)}
      {...(disabled ? {} : listeners)}
      data-testid={`card-${card.id}`}
    >
      <div className="flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={clsx(
                  "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                  PRIORITY_STYLES[normalized.priority]
                )}
              >
                {PRIORITY_LABELS[normalized.priority]}
              </span>
              {normalized.dueDate && (
                <span
                  className={clsx(
                    "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                    overdue
                      ? "border-red-200 bg-red-50 text-red-700"
                      : "border-[var(--stroke)] bg-[var(--surface)] text-[var(--navy-dark)]"
                  )}
                >
                  {overdue ? `Overdue ${normalized.dueDate}` : `Due ${normalized.dueDate}`}
                </span>
              )}
            </div>
            <h4 className="break-words font-display text-[15px] font-semibold leading-snug text-[var(--navy-dark)]">
              {normalized.title}
            </h4>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {onOpenEdit && (
              <button
                type="button"
                onClick={() => onOpenEdit(normalized)}
                disabled={disabled}
                title={`Edit ${normalized.title}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--gray-text)] transition hover:bg-[var(--primary-blue)]/10 hover:text-[var(--primary-blue)] disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={`Edit ${normalized.title}`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(normalized.id)}
              disabled={disabled}
              title={`Delete ${normalized.title}`}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={`Delete ${normalized.title}`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                <line x1="10" x2="10" y1="11" y2="17" />
                <line x1="14" x2="14" y1="11" y2="17" />
              </svg>
            </button>
          </div>
        </div>

        <p className="mt-1.5 break-words text-[13px] leading-relaxed text-[var(--gray-text)]">
          {normalized.details || "No details yet."}
        </p>

        {(normalized.tags.length > 0 ||
          normalized.assignee ||
          normalized.checklist.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--stroke)]/70 pt-2.5">
            <div className="flex flex-wrap items-center gap-1">
              {normalized.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--navy-dark)]"
                >
                  #{tag}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--gray-text)]">
              {normalized.checklist.length > 0 && (
                <span className="text-[var(--primary-blue)]">
                  {completedSubtasks}/{normalized.checklist.length} tasks
                </span>
              )}
              {normalized.assignee && (
                <span className="rounded-full bg-[var(--navy-dark)]/8 px-2 py-0.5 text-[10px] font-bold text-[var(--navy-dark)]">
                  {normalized.assignee}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};
