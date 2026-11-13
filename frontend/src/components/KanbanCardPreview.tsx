import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="flex flex-col rounded-2xl border border-[var(--primary-blue)]/40 bg-white p-4 shadow-[0_18px_32px_rgba(3,33,71,0.18)]">
    <div className="mb-2 h-1 w-8 rounded-full bg-[var(--accent-yellow)]" />
    <h4 className="break-words font-display text-[15px] font-semibold leading-snug text-[var(--navy-dark)]">
      {card.title}
    </h4>
    <p className="mt-1.5 break-words text-[13px] leading-relaxed text-[var(--gray-text)]">
      {card.details || "No details yet."}
    </p>
  </article>
);
