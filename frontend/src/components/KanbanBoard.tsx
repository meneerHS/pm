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
import { AccountModal } from "@/components/AccountModal";
import { BoardSwitcher } from "@/components/BoardSwitcher";
import { CardDetailModal } from "@/components/CardDetailModal";
import { ChatSidebar } from "@/components/ChatSidebar";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { KanbanColumn } from "@/components/KanbanColumn";
import type { NewCardPayload } from "@/components/NewCardForm";
import {
  createBoard,
  deleteBoard,
  fetchBoardDetail,
  listBoards,
  saveBoardById,
  UnauthorizedError,
  updateBoardMeta,
  type BoardDetail,
  type BoardSummary,
  type UserProfile,
} from "@/lib/api";
import {
  cardMatchesFilters,
  collectBoardTags,
  computeBoardStats,
  createId,
  DEFAULT_FILTERS,
  hasActiveFilters,
  moveCard,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  type BoardData,
  type BoardFilters,
  type Card,
  type Priority,
} from "@/lib/kanban";

type KanbanBoardProps = {
  user?: UserProfile;
  username?: string;
  onUserChange?: (user: UserProfile) => void;
  onLogout?: () => void;
};

const toSummary = (detail: BoardDetail): BoardSummary => ({
  id: detail.id,
  name: detail.name,
  description: detail.description,
  card_count: detail.card_count,
  done_count: detail.done_count,
  overdue_count: detail.overdue_count,
  created_at: detail.created_at,
  updated_at: detail.updated_at,
});

export const KanbanBoard = ({
  user,
  username,
  onUserChange,
  onLogout,
}: KanbanBoardProps = {}) => {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [activeBoardId, setActiveBoardId] = useState<number | null>(null);
  const [board, setBoard] = useState<BoardData | null>(null);
  const boardRef = useRef<BoardData | null>(null);
  const activeBoardIdRef = useRef<number | null>(null);
  const lastSavedBoardRef = useRef<BoardData | null>(null);

  const [isLoadingBoard, setIsLoadingBoard] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_FILTERS);

  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const isMountedRef = useRef(true);
  const onLogoutRef = useRef(onLogout);
  useEffect(() => {
    onLogoutRef.current = onLogout;
  }, [onLogout]);

  const syncSummaryInList = useCallback((detail: BoardDetail) => {
    const summary = toSummary(detail);
    setBoards((prev) =>
      prev.map((item) => (item.id === summary.id ? summary : item))
    );
  }, []);

  const loadBoardById = useCallback(
    async (boardId: number) => {
      setIsLoadingBoard(true);
      setLoadError(null);
      setSyncError(null);
      setEditingCard(null);
      setFilters(DEFAULT_FILTERS);
      try {
        const detail = await fetchBoardDetail(boardId);
        if (!isMountedRef.current) return;
        activeBoardIdRef.current = detail.id;
        boardRef.current = detail.data;
        lastSavedBoardRef.current = detail.data;
        setActiveBoardId(detail.id);
        setBoard(detail.data);
        syncSummaryInList(detail);
      } catch (err) {
        if (!isMountedRef.current) return;
        if (err instanceof UnauthorizedError) {
          onLogoutRef.current?.();
          return;
        }
        setLoadError("Failed to load board from server.");
      } finally {
        if (isMountedRef.current) {
          setIsLoadingBoard(false);
        }
      }
    },
    [syncSummaryInList]
  );

  const loadWorkspace = useCallback(async () => {
    setIsLoadingBoard(true);
    setLoadError(null);
    try {
      const summaries = await listBoards();
      if (!isMountedRef.current) return;
      setBoards(summaries);
      if (summaries.length === 0) {
        activeBoardIdRef.current = null;
        boardRef.current = null;
        lastSavedBoardRef.current = null;
        setActiveBoardId(null);
        setBoard(null);
        setIsLoadingBoard(false);
        return;
      }
      const targetId =
        activeBoardIdRef.current &&
        summaries.some((item) => item.id === activeBoardIdRef.current)
          ? activeBoardIdRef.current
          : summaries[0].id;
      const detail = await fetchBoardDetail(targetId);
      if (!isMountedRef.current) return;
      activeBoardIdRef.current = detail.id;
      boardRef.current = detail.data;
      lastSavedBoardRef.current = detail.data;
      setActiveBoardId(detail.id);
      setBoard(detail.data);
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err instanceof UnauthorizedError) {
        onLogoutRef.current?.();
        return;
      }
      setLoadError("Failed to load board from server.");
    } finally {
      if (isMountedRef.current) {
        setIsLoadingBoard(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadWorkspace();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadWorkspace]);

  const applyBoardUpdate = (updater: (prev: BoardData) => BoardData) => {
    const currentId = activeBoardIdRef.current;
    if (!boardRef.current || currentId === null || isAiBusy) return;
    const nextBoard = updater(boardRef.current);
    boardRef.current = nextBoard;
    setBoard(nextBoard);
    setSyncError(null);

    const stats = computeBoardStats(nextBoard);
    setBoards((prev) =>
      prev.map((item) =>
        item.id === currentId
          ? {
              ...item,
              card_count: stats.total,
              done_count: stats.done,
              overdue_count: stats.overdue,
            }
          : item
      )
    );

    saveQueueRef.current = saveQueueRef.current
      .catch(() => {})
      .then(async () => {
        const saved = await saveBoardById(currentId, nextBoard);
        if (activeBoardIdRef.current === currentId) {
          lastSavedBoardRef.current = saved.data;
          syncSummaryInList(saved);
        }
      })
      .catch((err) => {
        if (err instanceof UnauthorizedError) {
          onLogout?.();
          return;
        }
        if (
          activeBoardIdRef.current === currentId &&
          lastSavedBoardRef.current &&
          boardRef.current === nextBoard
        ) {
          boardRef.current = lastSavedBoardRef.current;
          setBoard(lastSavedBoardRef.current);
          const revertedStats = computeBoardStats(lastSavedBoardRef.current);
          setBoards((prev) =>
            prev.map((item) =>
              item.id === currentId
                ? {
                    ...item,
                    card_count: revertedStats.total,
                    done_count: revertedStats.done,
                    overdue_count: revertedStats.overdue,
                  }
                : item
            )
          );
        }
        setSyncError("Failed to save changes to server.");
      });
  };

  const handleAIBoardUpdate = (updatedBoard: BoardData) => {
    boardRef.current = updatedBoard;
    lastSavedBoardRef.current = updatedBoard;
    setBoard(updatedBoard);
    setSyncError(null);
    const currentId = activeBoardIdRef.current;
    if (currentId !== null) {
      const stats = computeBoardStats(updatedBoard);
      setBoards((prev) =>
        prev.map((item) =>
          item.id === currentId
            ? {
                ...item,
                card_count: stats.total,
                done_count: stats.done,
                overdue_count: stats.overdue,
              }
            : item
        )
      );
    }
  };

  const handleCreateBoard = async (payload: {
    name: string;
    description: string;
    template: "starter" | "blank";
  }) => {
    const created = await createBoard(payload);
    setBoards((prev) => [...prev, toSummary(created)]);
    activeBoardIdRef.current = created.id;
    boardRef.current = created.data;
    lastSavedBoardRef.current = created.data;
    setActiveBoardId(created.id);
    setBoard(created.data);
    setFilters(DEFAULT_FILTERS);
    setSyncError(null);
  };

  const handleUpdateBoardMeta = async (
    boardId: number,
    payload: { name: string; description: string }
  ) => {
    const updated = await updateBoardMeta(boardId, payload);
    syncSummaryInList(updated);
  };

  const handleDeleteBoard = async (boardId: number) => {
    await deleteBoard(boardId);
    const remaining = boards.filter((item) => item.id !== boardId);
    setBoards(remaining);
    if (remaining.length === 0) {
      activeBoardIdRef.current = null;
      boardRef.current = null;
      lastSavedBoardRef.current = null;
      setActiveBoardId(null);
      setBoard(null);
    } else {
      await loadBoardById(remaining[0].id);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const cardsById = useMemo(() => board?.cards ?? {}, [board]);
  const allTags = useMemo(
    () => (board ? collectBoardTags(board) : []),
    [board]
  );
  const stats = useMemo(
    () =>
      board
        ? computeBoardStats(board)
        : { total: 0, done: 0, completionPct: 0, overdue: 0, highPriority: 0 },
    [board]
  );
  const activeBoardMeta = useMemo(
    () => boards.find((item) => item.id === activeBoardId) ?? null,
    [boards, activeBoardId]
  );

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

  const handleAddCard = (columnId: string, payload: NewCardPayload) => {
    const id = createId("card");
    applyBoardUpdate((prev) => ({
      ...prev,
      cards: {
        ...prev.cards,
        [id]: {
          id,
          title: payload.title,
          details: payload.details,
          priority: payload.priority,
          dueDate: payload.dueDate,
          assignee: payload.assignee,
          tags: payload.tags,
          checklist: [],
        },
      },
      columns: prev.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    }));
  };

  const handleSaveCard = (updated: Card) => {
    applyBoardUpdate((prev) => {
      if (!prev.cards[updated.id]) {
        return prev;
      }
      return {
        ...prev,
        cards: {
          ...prev.cards,
          [updated.id]: updated,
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

  const handleDeleteCardById = (cardId: string) => {
    if (!boardRef.current) return;
    const ownerColumn = boardRef.current.columns.find((col) =>
      col.cardIds.includes(cardId)
    );
    if (ownerColumn) {
      handleDeleteCard(ownerColumn.id, cardId);
    }
  };

  if (isLoadingBoard) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)] text-sm font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
        Loading board...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-6">
        <div className="w-full max-w-md rounded-2xl border border-[var(--stroke)] bg-white p-6 text-center shadow-[0_8px_24px_rgba(3,33,71,0.06)]">
          <p role="alert" className="text-sm font-semibold text-red-700">
            {loadError}
          </p>
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadWorkspace()}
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
  const displayLabel = user?.display_name || user?.username || username;
  const filtersActive = hasActiveFilters(filters);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[var(--surface)]">
      <div className="pointer-events-none absolute left-0 top-0 h-[380px] w-[380px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.18)_0%,_rgba(32,157,215,0.03)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[420px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.14)_0%,_rgba(117,57,145,0.03)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen w-full flex-col gap-4 px-4 pb-10 pt-5 sm:px-6 xl:px-8">
        <header className="flex flex-col gap-3 rounded-2xl border border-[var(--stroke)] bg-white/90 px-5 py-4 shadow-[0_8px_24px_rgba(3,33,71,0.06)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="h-9 w-1.5 rounded-full bg-[var(--accent-yellow)]" />
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-display text-xl font-bold tracking-tight text-[var(--navy-dark)] sm:text-2xl">
                    Kanban Studio
                  </h1>
                  {activeBoardMeta && (
                    <span className="rounded-full bg-[var(--primary-blue)]/10 px-2.5 py-0.5 text-xs font-semibold text-[var(--primary-blue)]">
                      {stats.total} cards - {stats.completionPct}% done
                    </span>
                  )}
                  {stats.overdue > 0 && (
                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                      {stats.overdue} overdue
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--gray-text)]">
                  {activeBoardMeta?.description ||
                    "Manage multiple boards, rich card metadata, and AI-assisted workflows."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {board && (
                <button
                  type="button"
                  onClick={() => setIsChatOpen((prev) => !prev)}
                  aria-expanded={isChatOpen}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary-purple)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:brightness-110"
                >
                  <span>{isChatOpen ? "Hide AI Assistant" : "AI Assistant"}</span>
                </button>
              )}

              {user && (
                <button
                  type="button"
                  onClick={() => setIsAccountOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stroke)] bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)]"
                >
                  <span>{user.role === "admin" ? "Account & Users" : "Account"}</span>
                </button>
              )}

              {onLogout && (
                <div className="flex items-center gap-2 rounded-full border border-[var(--stroke)] bg-[var(--surface)] py-1 pl-3 pr-1.5">
                  {displayLabel && (
                    <span className="text-xs font-semibold text-[var(--navy-dark)]">
                      {displayLabel}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[var(--navy-dark)] shadow-2xs transition hover:text-[var(--primary-blue)]"
                  >
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--stroke)] pt-3">
            <BoardSwitcher
              boards={boards}
              activeBoardId={activeBoardId}
              onSelectBoard={(boardId) => void loadBoardById(boardId)}
              onCreateBoard={handleCreateBoard}
              onUpdateBoardMeta={handleUpdateBoardMeta}
              onDeleteBoard={handleDeleteBoard}
              disabled={isAiBusy}
            />

            {board && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[var(--gray-text)]">
                  Progress
                </span>
                <div
                  className="h-2 w-28 overflow-hidden rounded-full bg-[var(--surface)]"
                  aria-label={`Board completion ${stats.completionPct}%`}
                >
                  <div
                    className="h-full rounded-full bg-[var(--primary-blue)] transition-all"
                    style={{ width: `${stats.completionPct}%` }}
                  />
                </div>
                <span className="text-[11px] font-bold text-[var(--navy-dark)]">
                  {stats.done}/{stats.total}
                </span>
              </div>
            )}
          </div>

          {board && (
            <div
              data-testid="filter-toolbar"
              className="flex flex-wrap items-center gap-2 border-t border-[var(--stroke)] pt-3"
            >
              <input
                type="search"
                aria-label="Search cards"
                placeholder="Search title, details, assignee, tags..."
                value={filters.query}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, query: e.target.value }))
                }
                className="min-w-[200px] flex-1 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              />

              <select
                aria-label="Filter by priority"
                value={filters.priority}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    priority: e.target.value as Priority | "all",
                  }))
                }
                className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              >
                <option value="all">All priorities</option>
                {PRIORITY_ORDER.map((level) => (
                  <option key={level} value={level}>
                    {PRIORITY_LABELS[level]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by tag"
                value={filters.tag}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, tag: e.target.value }))
                }
                className="rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)] focus:bg-white"
              >
                <option value="all">All tags</option>
                {allTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)]">
                <input
                  type="checkbox"
                  checked={filters.overdueOnly}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      overdueOnly: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[var(--secondary-purple)]"
                />
                <span>Overdue only</span>
              </label>

              {filtersActive && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                  className="rounded-xl border border-[var(--primary-blue)]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--primary-blue)] hover:bg-[var(--primary-blue)]/5"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {syncError && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {syncError}
            </p>
          )}
        </header>

        {!board ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="max-w-md rounded-2xl border border-dashed border-[var(--stroke)] bg-white/90 p-8 text-center shadow-[0_8px_24px_rgba(3,33,71,0.05)]">
              <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--accent-yellow)]" />
              <h2 className="font-display text-lg font-bold text-[var(--navy-dark)]">
                No boards yet
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--gray-text)]">
                Create your first Kanban board using the &ldquo;+ New board&rdquo;
                button above to start organizing tasks.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-5 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <section className="flex items-start gap-4 overflow-x-auto pb-3">
                  {board.columns.map((column, index) => {
                    const isDoneColumn =
                      column.id === "col-done" ||
                      index === board.columns.length - 1;
                    const columnCards = column.cardIds
                      .map((cardId) => board.cards[cardId])
                      .filter(Boolean);
                    const visibleCards = filtersActive
                      ? columnCards.filter((card) =>
                          cardMatchesFilters(card, filters, isDoneColumn)
                        )
                      : columnCards;

                    return (
                      <KanbanColumn
                        key={column.id}
                        column={column}
                        cards={visibleCards}
                        totalColumnCards={columnCards.length}
                        isDoneColumn={isDoneColumn}
                        onRename={handleRenameColumn}
                        onAddCard={handleAddCard}
                        onOpenEditCard={(card) => setEditingCard(card)}
                        onDeleteCard={handleDeleteCard}
                        disabled={isAiBusy}
                      />
                    );
                  })}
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
              boardId={activeBoardId}
              boardName={activeBoardMeta?.name}
              isOpen={isChatOpen}
              onLoadingChange={setIsAiBusy}
              onUnauthorized={onLogout}
              onBoardUpdate={handleAIBoardUpdate}
              onClose={() => setIsChatOpen(false)}
            />
          </div>
        )}
      </main>

      {editingCard && (
        <CardDetailModal
          card={editingCard}
          onSave={handleSaveCard}
          onDelete={handleDeleteCardById}
          onClose={() => setEditingCard(null)}
        />
      )}

      {isAccountOpen && user && (
        <AccountModal
          user={user}
          onUserChange={(updated) => onUserChange?.(updated)}
          onAccountDeleted={() => {
            setIsAccountOpen(false);
            onLogout?.();
          }}
          onUnauthorized={onLogout}
          onClose={() => setIsAccountOpen(false)}
        />
      )}
    </div>
  );
};
