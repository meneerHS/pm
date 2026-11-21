import { normalizeCard, PRIORITY_LABELS, type Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => {
  const normalized = normalizeCard(card);
  return (
    <article className="flex flex-col rounded-2xl border border-[var(--primary-blue)]/40 bg-white p-4 shadow-[0_18px_32px_rgba(3,33,71,0.18)]">
      <div className="mb-1.5 flex items-center gap-2">
        <div className="h-1 w-8 rounded-full bg-[var(--accent-yellow)]" />
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--primary-blue)]">
          {PRIORITY_LABELS[normalized.priority]}
        </span>
      </div>
      <h4 className="break-words font-display text-[15px] font-semibold leading-snug text-[var(--navy-dark)]">
        {normalized.title}
      </h4>
      <p className="mt-1.5 break-words text-[13px] leading-relaxed text-[var(--gray-text)]">
        {normalized.details || "No details yet."}
      </p>
    </article>
  );
};
