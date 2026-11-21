"use client";

import { useState, type FormEvent } from "react";
import {
  createId,
  normalizeCard,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  type Card,
  type ChecklistItem,
  type Priority,
} from "@/lib/kanban";

type CardDetailModalProps = {
  card: Card;
  onSave: (updated: Card) => void;
  onDelete: (cardId: string) => void;
  onClose: () => void;
};

export const CardDetailModal = ({
  card,
  onSave,
  onDelete,
  onClose,
}: CardDetailModalProps) => {
  const initial = normalizeCard(card);
  const [title, setTitle] = useState(initial.title);
  const [details, setDetails] = useState(initial.details);
  const [priority, setPriority] = useState<Priority>(initial.priority);
  const [dueDate, setDueDate] = useState(initial.dueDate ?? "");
  const [assignee, setAssignee] = useState(initial.assignee);
  const [tagsInput, setTagsInput] = useState(initial.tags.join(", "));
  const [checklist, setChecklist] = useState<ChecklistItem[]>(initial.checklist);
  const [newSubtask, setNewSubtask] = useState("");

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed || checklist.length >= 20) return;
    setChecklist((prev) => [
      ...prev,
      { id: createId("chk"), text: trimmed, done: false },
    ]);
    setNewSubtask("");
  };

  const handleToggleSubtask = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const handleRemoveSubtask = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const parsedTags = tagsInput
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 8);

    onSave({
      id: card.id,
      title: trimmedTitle,
      details: details.trim(),
      priority,
      dueDate: dueDate.trim() || null,
      assignee: assignee.trim(),
      tags: parsedTags,
      checklist,
    });
    onClose();
  };

  const completedCount = checklist.filter((item) => item.done).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit card details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy-dark)]/40 px-4 py-6 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-[var(--stroke)] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--stroke)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="h-5 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
            <h2 className="font-display text-lg font-bold text-[var(--navy-dark)]">
              Edit Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card dialog"
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--gray-text)] hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-6">
          <div>
            <label
              htmlFor="card-modal-title"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
            >
              Title
            </label>
            <input
              id="card-modal-title"
              aria-label="Edit card title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              required
              className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-sm font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="card-modal-details"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
            >
              Details
            </label>
            <textarea
              id="card-modal-details"
              aria-label="Edit card details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={2000}
              rows={3}
              className="mt-1 w-full resize-none rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-xs leading-5 text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="card-modal-priority"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
              >
                Priority
              </label>
              <select
                id="card-modal-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              >
                {PRIORITY_ORDER.map((level) => (
                  <option key={level} value={level}>
                    {PRIORITY_LABELS[level]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="card-modal-due"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
              >
                Due date
              </label>
              <input
                id="card-modal-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />
            </div>

            <div>
              <label
                htmlFor="card-modal-assignee"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
              >
                Assignee
              </label>
              <input
                id="card-modal-assignee"
                type="text"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                placeholder="Alex"
                maxLength={80}
                className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="card-modal-tags"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
            >
              Tags (comma separated)
            </label>
            <input
              id="card-modal-tags"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="frontend, launch, q4"
              className="mt-1 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--navy-dark)]">
                Subtasks
              </span>
              <span className="text-[11px] font-semibold text-[var(--primary-blue)]">
                {completedCount}/{checklist.length} done
              </span>
            </div>

            {checklist.length > 0 && (
              <ul className="space-y-1.5">
                {checklist.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => handleToggleSubtask(item.id)}
                        className="h-3.5 w-3.5 accent-[var(--secondary-purple)]"
                      />
                      <span
                        className={
                          item.done
                            ? "truncate text-[var(--gray-text)] line-through"
                            : "truncate text-[var(--navy-dark)]"
                        }
                      >
                        {item.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubtask(item.id)}
                      aria-label={`Remove subtask ${item.text}`}
                      className="text-[11px] font-semibold text-[var(--gray-text)] hover:text-red-600"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="New subtask"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="Add a subtask..."
                maxLength={200}
                className="min-w-0 flex-1 rounded-lg border border-[var(--stroke)] bg-white px-3 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="rounded-lg bg-[var(--primary-blue)] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                Add
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--stroke)] pt-4">
            <button
              type="button"
              onClick={() => {
                onDelete(card.id);
                onClose();
              }}
              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
            >
              Delete card
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--stroke)] px-3.5 py-1.5 text-xs font-semibold text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--secondary-purple)] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
