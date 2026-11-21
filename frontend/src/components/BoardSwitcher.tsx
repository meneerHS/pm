"use client";

import { useState, type FormEvent } from "react";
import clsx from "clsx";
import type { BoardSummary } from "@/lib/api";

type BoardSwitcherProps = {
  boards: BoardSummary[];
  activeBoardId: number | null;
  onSelectBoard: (boardId: number) => void;
  onCreateBoard: (payload: {
    name: string;
    description: string;
    template: "starter" | "blank";
  }) => Promise<void>;
  onUpdateBoardMeta: (
    boardId: number,
    payload: { name: string; description: string }
  ) => Promise<void>;
  onDeleteBoard: (boardId: number) => Promise<void>;
  disabled?: boolean;
};

export const BoardSwitcher = ({
  boards,
  activeBoardId,
  onSelectBoard,
  onCreateBoard,
  onUpdateBoardMeta,
  onDeleteBoard,
  disabled = false,
}: BoardSwitcherProps) => {
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState<"starter" | "blank">("blank");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeBoard = boards.find((b) => b.id === activeBoardId) ?? null;

  const openCreate = () => {
    setName("");
    setDescription("");
    setTemplate("blank");
    setError(null);
    setConfirmDelete(false);
    setModalMode("create");
  };

  const openEdit = () => {
    if (!activeBoard) return;
    setName(activeBoard.name);
    setDescription(activeBoard.description);
    setError(null);
    setConfirmDelete(false);
    setModalMode("edit");
  };

  const closeModal = () => {
    setModalMode(null);
    setError(null);
    setConfirmDelete(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setIsSubmitting(true);
    setError(null);
    try {
      if (modalMode === "create") {
        await onCreateBoard({
          name: trimmed,
          description: description.trim(),
          template,
        });
      } else if (modalMode === "edit" && activeBoard) {
        await onUpdateBoardMeta(activeBoard.id, {
          name: trimmed,
          description: description.trim(),
        });
      }
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save board.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!activeBoard) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await onDeleteBoard(activeBoard.id);
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete board.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="board-switcher">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Kanban boards">
        {boards.map((board) => {
          const isActive = board.id === activeBoardId;
          return (
            <button
              key={board.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={disabled}
              onClick={() => onSelectBoard(board.id)}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition disabled:opacity-60",
                isActive
                  ? "border-[var(--primary-blue)] bg-[var(--primary-blue)] text-white shadow-2xs"
                  : "border-[var(--stroke)] bg-[var(--surface)] text-[var(--navy-dark)] hover:border-[var(--primary-blue)]/50 hover:bg-white"
              )}
            >
              <span>{board.name}</span>
              <span
                className={clsx(
                  "rounded-full px-1.5 py-0.2 text-[10px]",
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-white text-[var(--gray-text)]"
                )}
              >
                {board.card_count}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={openCreate}
        disabled={disabled}
        className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--primary-blue)]/60 bg-white px-3 py-1 text-xs font-semibold text-[var(--primary-blue)] transition hover:bg-[var(--primary-blue)]/5 disabled:opacity-50"
      >
        <span>+ New board</span>
      </button>

      {activeBoard && (
        <button
          type="button"
          onClick={openEdit}
          disabled={disabled}
          aria-label="Board settings"
          className="inline-flex items-center gap-1 rounded-full border border-[var(--stroke)] bg-white px-3 py-1 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)]/50 hover:text-[var(--primary-blue)] disabled:opacity-50"
        >
          <span>Board settings</span>
        </button>
      )}

      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === "create" ? "Create board" : "Board settings"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy-dark)]/40 px-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--stroke)] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--stroke)] pb-3">
              <div className="flex items-center gap-2">
                <span className="h-5 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
                <h2 className="font-display text-lg font-bold text-[var(--navy-dark)]">
                  {modalMode === "create" ? "Create New Board" : "Board Settings"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close board dialog"
                className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--gray-text)] hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="board-name-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
                >
                  Board name
                </label>
                <input
                  id="board-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Q2 Launch Plan"
                  maxLength={100}
                  required
                  className="mt-1.5 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="board-desc-input"
                  className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
                >
                  Description
                </label>
                <textarea
                  id="board-desc-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Key objectives and milestones for this project..."
                  maxLength={400}
                  rows={2}
                  className="mt-1.5 w-full resize-none rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                />
              </div>

              {modalMode === "create" && (
                <div>
                  <label
                    htmlFor="board-template-select"
                    className="block text-xs font-semibold uppercase tracking-wider text-[var(--navy-dark)]"
                  >
                    Template
                  </label>
                  <select
                    id="board-template-select"
                    value={template}
                    onChange={(e) =>
                      setTemplate(e.target.value as "starter" | "blank")
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
                  >
                    <option value="blank">Blank board (5 empty columns)</option>
                    <option value="starter">Starter template (8 sample cards)</option>
                  </select>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                >
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                {modalMode === "edit" && activeBoard ? (
                  confirmDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={isSubmitting}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-lg border border-[var(--stroke)] px-2.5 py-1.5 text-xs font-semibold text-[var(--gray-text)]"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      Delete board
                    </button>
                  )
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-lg border border-[var(--stroke)] px-3.5 py-1.5 text-xs font-semibold text-[var(--gray-text)] hover:text-[var(--navy-dark)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="rounded-lg bg-[var(--secondary-purple)] px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                  >
                    {modalMode === "create" ? "Create board" : "Save changes"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
