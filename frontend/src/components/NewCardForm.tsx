import { useState, type FormEvent } from "react";
import {
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  type Priority,
} from "@/lib/kanban";

export type NewCardPayload = {
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
  assignee: string;
  tags: string[];
};

const initialFormState = {
  title: "",
  details: "",
  priority: "medium" as Priority,
  dueDate: "",
  assignee: "",
  tags: "",
};

type NewCardFormProps = {
  onAdd: (payload: NewCardPayload) => void;
  disabled?: boolean;
};

export const NewCardForm = ({ onAdd, disabled = false }: NewCardFormProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [formState, setFormState] = useState(initialFormState);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled || !formState.title.trim()) {
      return;
    }
    const tags = formState.tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 8);

    onAdd({
      title: formState.title.trim(),
      details: formState.details.trim(),
      priority: formState.priority,
      dueDate: formState.dueDate.trim() || null,
      assignee: formState.assignee.trim(),
      tags,
    });
    setFormState(initialFormState);
    setIsOpen(false);
  };

  return (
    <div className="mt-3">
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-2.5 rounded-2xl border border-[var(--stroke)] bg-white p-3.5 shadow-[0_4px_12px_rgba(3,33,71,0.05)]"
        >
          <input
            value={formState.title}
            onChange={(event) =>
              setFormState((prev) => ({ ...prev, title: event.target.value }))
            }
            placeholder="Card title"
            maxLength={200}
            disabled={disabled}
            className="w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white disabled:opacity-60"
            required
          />
          <textarea
            value={formState.details}
            onChange={(event) =>
              setFormState((prev) => ({ ...prev, details: event.target.value }))
            }
            placeholder="Details"
            maxLength={2000}
            rows={2}
            disabled={disabled}
            className="w-full resize-none rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs leading-5 text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white disabled:opacity-60"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="New card priority"
              value={formState.priority}
              onChange={(event) =>
                setFormState((prev) => ({
                  ...prev,
                  priority: event.target.value as Priority,
                }))
              }
              disabled={disabled}
              className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            >
              {PRIORITY_ORDER.map((level) => (
                <option key={level} value={level}>
                  {PRIORITY_LABELS[level]}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="New card due date"
              value={formState.dueDate}
              onChange={(event) =>
                setFormState((prev) => ({
                  ...prev,
                  dueDate: event.target.value,
                }))
              }
              disabled={disabled}
              className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              aria-label="New card assignee"
              value={formState.assignee}
              onChange={(event) =>
                setFormState((prev) => ({
                  ...prev,
                  assignee: event.target.value,
                }))
              }
              placeholder="Assignee"
              maxLength={80}
              disabled={disabled}
              className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
            <input
              type="text"
              aria-label="New card tags"
              value={formState.tags}
              onChange={(event) =>
                setFormState((prev) => ({ ...prev, tags: event.target.value }))
              }
              placeholder="Tags (comma sep)"
              disabled={disabled}
              className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setFormState(initialFormState);
              }}
              className="rounded-lg border border-[var(--stroke)] px-3 py-1.5 text-xs font-semibold text-[var(--gray-text)] transition hover:border-[var(--navy-dark)]/20 hover:text-[var(--navy-dark)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disabled}
              className="rounded-lg bg-[var(--secondary-purple)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              Add card
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          disabled={disabled}
          className="w-full rounded-xl border border-dashed border-[var(--stroke)] bg-white/60 px-3 py-2 text-xs font-semibold text-[var(--primary-blue)] transition hover:border-[var(--primary-blue)]/50 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Add a card
        </button>
      )}
    </div>
  );
};
