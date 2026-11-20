"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { ChatSidebar } from "@/components/ChatSidebar";
import { fetchBoard, saveBoard, UnauthorizedError } from "@/lib/api";
import { createId, moveCard, type BoardData } from "@/lib/kanban";

type KanbanBoardProps = {
  username?: string;
  onLogout?: () => void;
};

export const KanbanBoard = ({ username, onLogout }: KanbanBoardProps = {}) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const boardRef = useRef<BoardData | null>(null);
  const lastSavedBoardRef = useRef<BoardData | null>(null);
  const [isLoadingBoard, setIsLoadingBoard] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const isMountedRef = useRef(true);

  const loadBoard = useCallback(async () => {
    setIsLoadingBoard(true);
    setLoadError(null);
    try {
      const data = await fetchBoard();
      if (!isMountedRef.current) return;
      boardRef.current = data;
      lastSavedBoardRef.current = data;
      setBoard(data);
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err instanceof UnauthorizedError) {
        onLogout?.();
        return;
      }
      setLoadError("Failed to load board from server.");
    } finally {
      if (isMountedRef.current) {
        setIsLoadingBoard(false);
      }
    }
  }, [onLogout]);

  useEffect(() => {
    isMountedRef.current = true;
    void loadBoard();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadBoard]);

  const applyBoardUpdate = (updater: (prev: BoardData) => BoardData) => {
    if (!boardRef.current || isAiBusy) return;
    const nextBoard = updater(boardRef.current);
    boardRef.current = nextBoard;
    setBoard(nextBoard);
    setSyncError(null);
    saveQueueRef.current = saveQueueRef.current
      .catch(() => {})
      .then(async () => {
        const saved = await saveBoard(nextBoard);
        lastSavedBoardRef.current = saved;
      })
      .catch((err) => {
        if (err instanceof UnauthorizedError) {
          onLogout?.();
          return;
        }
        if (lastSavedBoardRef.current && boardRef.current === nextBoard) {
          boardRef.current = lastSavedBoardRef.current;
          setBoard(lastSavedBoardRef.current);
        }
        setSyncError("Failed to save changes to server.");
      });
  };

  const handleAIBoardUpdate = (updatedBoard: BoardData) => {
    boardRef.current = updatedBoard;
    lastSavedBoardRef.current = updatedBoard;
    setBoard(updatedBoard);
    setSyncError(null);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const cardsById = useMemo(() => board?.cards ?? {}, [board]);

  const handleDragStart = (event: DragStartEvent) => {
    if (isAiBusy) return;
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (isAiBusy || !over || active.id === over.id) {
      return;
    }

    applyBoardUpdate((prev) => ({
      ...prev,
      columns: moveCard(prev.columns, active.id as string, over.id as string),
    }));
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    applyBoardUpdate((prev) => ({
      ...prev,
      columns: prev.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    }));
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    const id = createId("card");
    applyBoardUpdate((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [id]: { id, title, details },
      },
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    }));
  };

  const handleEditCard = (cardId: string, title: string, details: string) => {
    applyBoardUpdate((prev) => {
      const existing = prev.cards[cardId];
      if (!existing) {
        return prev;
      }
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [cardId]: {
            ...existing,
            title,
            details,
          },
        },
      };
    });
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    applyBoardUpdate((prev) => ({
      ...prev,
      cards: Object.fromEntries(
        Object.entries(prev.cards).filter(([id]) => id !== cardId)
      ),
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? {
              ...column,
              cardIds: column.cardIds.filter((id) => id !== cardId),
            }
          : column
      ),
    }));
  };

  if (isLoadingBoard) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)] text-sm font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
        Loading board...
      </div>
    );
  }

  if (loadError || !board) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-6">
        <div className="w-full max-w-md rounded-2xl border border-[var(--stroke)] bg-white p-6 text-center shadow-[0_8px_24px_rgba(3,33,71,0.06)]">
          <p role="alert" className="text-sm font-semibold text-red-700">
            {loadError || "Unable to load board."}
          </p>
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadBoard()}
              className="rounded-full bg-[var(--secondary-purple)] px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Retry
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold text-[var(--navy-dark)] transition hover:text-[var(--primary-blue)]"
              >
                Log out
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeCard = activeCardId ? cardsById[activeCardId] : null;
  const totalCards = Object.keys(board.cards).length;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[var(--surface)]">
      <div className="pointer-events-none absolute left-0 top-0 h-[380px] w-[380px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.18)_0%,_rgba(32,157,215,0.03)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[420px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.14)_0%,_rgba(117,57,145,0.03)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen w-full flex-col gap-5 px-4 pb-10 pt-5 sm:px-6 xl:px-8">
        <header className="flex flex-col gap-3 rounded-2xl border border-[var(--stroke)] bg-white/90 px-5 py-4 shadow-[0_8px_24px_rgba(3,33,71,0.06)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="h-9 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-xl font-bold tracking-tight text-[var(--navy-dark)] sm:text-2xl">
                    Kanban Studio
                  </h1>
                  <span className="rounded-full bg-[var(--primary-blue)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--primary-blue)]">
                    {totalCards} cards
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--gray-text)]">
                  Rename columns, edit cards inline, and drag tasks across stages.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="hidden items-center gap-2 2xl:flex">
                {board.columns.map((column) => (
                  <div
                    key={column.id}
                    className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold text-[var(--navy-dark)]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
                    <span>{column.title}</span>
                    <span className="text-[var(--gray-text)]">
                      ({column.cardIds.length})
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsChatOpen((prev) => !prev)}
                aria-expanded={isChatOpen}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary-purple)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:brightness-110"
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
                  <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
                </svg>
                <span>{isChatOpen ? "Hide AI Assistant" : "AI Assistant"}</span>
              </button>

              {onLogout && (
                <div className="flex items-center gap-2 rounded-full border border-[var(--stroke)] bg-[var(--surface)] py-1 pl-3 pr-1.5">
                  {username && (
                    <span className="text-xs font-semibold text-[var(--navy-dark)]">
                      {username}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[var(--navy-dark)] shadow-2xs transition hover:text-[var(--primary-blue)]"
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
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" x2="9" y1="12" y2="12" />
                    </svg>
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {syncError && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {syncError}
            </p>
          )}
        </header>

        <div className="flex flex-1 flex-col gap-5 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <section className="flex items-start gap-4 overflow-x-auto pb-3">
                {board.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds
                      .map((cardId) => board.cards[cardId])
                      .filter(Boolean)}
                    onRename={handleRenameColumn}
                    onAddCard={handleAddCard}
                    onEditCard={handleEditCard}
                    onDeleteCard={handleDeleteCard}
                    disabled={isAiBusy}
                  />
                ))}
              </section>
              <DragOverlay>
                {activeCard ? (
                  <div className="w-[260px]">
                    <KanbanCardPreview card={activeCard} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>

          <ChatSidebar
            isOpen={isChatOpen}
            onLoadingChange={setIsAiBusy}
            onUnauthorized={onLogout}
            onBoardUpdate={handleAIBoardUpdate}
            onClose={() => setIsChatOpen(false)}
          />
        </div>
      </main>
    </div>
  );
};
