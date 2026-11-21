export type Priority = "low" | "medium" | "high" | "urgent";

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type Card = {
  id: string;
  title: string;
  details: string;
  priority?: Priority;
  dueDate?: string | null;
  tags?: string[];
  assignee?: string;
  checklist?: ChecklistItem[];
};

export type NormalizedCard = {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
  tags: string[];
  assignee: string;
  checklist: ChecklistItem[];
};

export type Column = {
  id: string;
  title: string;
  cardIds: string[];
};

export type BoardData = {
  columns: Column[];
  cards: Record<string, Card>;
};

export type BoardFilters = {
  query: string;
  priority: Priority | "all";
  tag: string;
  overdueOnly: boolean;
};

export const DEFAULT_FILTERS: BoardFilters = {
  query: "",
  priority: "all",
  tag: "all",
  overdueOnly: false,
};

export const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low"];

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const initialData: BoardData = {
  columns: [
    { id: "col-backlog", title: "Backlog", cardIds: ["card-1", "card-2"] },
    { id: "col-discovery", title: "Discovery", cardIds: ["card-3"] },
    {
      id: "col-progress",
      title: "In Progress",
      cardIds: ["card-4", "card-5"],
    },
    { id: "col-review", title: "Review", cardIds: ["card-6"] },
    { id: "col-done", title: "Done", cardIds: ["card-7", "card-8"] },
  ],
  cards: {
    "card-1": {
      id: "card-1",
      title: "Align roadmap themes",
      details: "Draft quarterly themes with impact statements and metrics.",
      priority: "high",
      dueDate: null,
      tags: ["strategy", "q4"],
      assignee: "Alex",
      checklist: [
        { id: "chk-1", text: "Synthesize leadership priorities", done: true },
        { id: "chk-2", text: "Share KPI targets", done: false },
      ],
    },
    "card-2": {
      id: "card-2",
      title: "Gather customer signals",
      details: "Review support tags, sales notes, and churn feedback.",
      priority: "medium",
      dueDate: null,
      tags: ["research"],
      assignee: "Maya",
      checklist: [],
    },
    "card-3": {
      id: "card-3",
      title: "Prototype analytics view",
      details: "Sketch initial dashboard layout and key drill-downs.",
      priority: "medium",
      dueDate: null,
      tags: ["design", "analytics"],
      assignee: "Liam",
      checklist: [],
    },
    "card-4": {
      id: "card-4",
      title: "Refine status language",
      details: "Standardize column labels and tone across the board.",
      priority: "low",
      dueDate: null,
      tags: ["ux"],
      assignee: "Maya",
      checklist: [],
    },
    "card-5": {
      id: "card-5",
      title: "Design card layout",
      details: "Add hierarchy and spacing for scanning dense lists.",
      priority: "high",
      dueDate: null,
      tags: ["design"],
      assignee: "Liam",
      checklist: [
        { id: "chk-3", text: "Review contrast tokens", done: true },
        { id: "chk-4", text: "Finalize badge spacing", done: false },
      ],
    },
    "card-6": {
      id: "card-6",
      title: "QA micro-interactions",
      details: "Verify hover, focus, and loading states.",
      priority: "urgent",
      dueDate: null,
      tags: ["qa"],
      assignee: "Alex",
      checklist: [],
    },
    "card-7": {
      id: "card-7",
      title: "Ship marketing page",
      details: "Final copy approved and asset pack delivered.",
      priority: "medium",
      dueDate: null,
      tags: ["launch"],
      assignee: "Alex",
      checklist: [],
    },
    "card-8": {
      id: "card-8",
      title: "Close onboarding sprint",
      details: "Document release notes and share internally.",
      priority: "low",
      dueDate: null,
      tags: ["ops"],
      assignee: "Maya",
      checklist: [],
    },
  },
};

export const normalizeCard = (card: Card): NormalizedCard => ({
  id: card.id,
  title: card.title,
  details: card.details ?? "",
  priority: card.priority ?? "medium",
  dueDate: card.dueDate ?? null,
  tags: Array.isArray(card.tags) ? card.tags : [],
  assignee: card.assignee ?? "",
  checklist: Array.isArray(card.checklist) ? card.checklist : [],
});

export const getTodayIso = (): string => new Date().toISOString().slice(0, 10);

export const isCardOverdue = (
  card: Card,
  isDoneColumn: boolean,
  todayIso: string = getTodayIso()
): boolean => {
  if (isDoneColumn || !card.dueDate) {
    return false;
  }
  return card.dueDate < todayIso;
};

export const cardMatchesFilters = (
  card: Card,
  filters: BoardFilters,
  isDoneColumn: boolean,
  todayIso: string = getTodayIso()
): boolean => {
  const normalized = normalizeCard(card);

  if (filters.priority !== "all" && normalized.priority !== filters.priority) {
    return false;
  }

  if (
    filters.tag !== "all" &&
    !normalized.tags.some(
      (tag) => tag.toLowerCase() === filters.tag.toLowerCase()
    )
  ) {
    return false;
  }

  if (filters.overdueOnly && !isCardOverdue(normalized, isDoneColumn, todayIso)) {
    return false;
  }

  const trimmedQuery = filters.query.trim().toLowerCase();
  if (trimmedQuery) {
    const haystack = [
      normalized.title,
      normalized.details,
      normalized.assignee,
      ...normalized.tags,
      ...normalized.checklist.map((item) => item.text),
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(trimmedQuery)) {
      return false;
    }
  }

  return true;
};

export const collectBoardTags = (board: BoardData): string[] => {
  const seen = new Map<string, string>();
  for (const card of Object.values(board.cards)) {
    for (const tag of card.tags ?? []) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, tag);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
};

export type BoardStats = {
  total: number;
  done: number;
  completionPct: number;
  overdue: number;
  highPriority: number;
};

export const computeBoardStats = (
  board: BoardData,
  todayIso: string = getTodayIso()
): BoardStats => {
  const cards = Object.values(board.cards);
  const total = cards.length;
  const doneCol =
    board.columns.find((col) => col.id === "col-done") ??
    board.columns[board.columns.length - 1];
  const doneIds = new Set(doneCol?.cardIds ?? []);
  const done = doneIds.size;
  const completionPct = total > 0 ? Math.round((done / total) * 100) : 0;

  let overdue = 0;
  let highPriority = 0;
  for (const card of cards) {
    const normalized = normalizeCard(card);
    const inDone = doneIds.has(normalized.id);
    if (isCardOverdue(normalized, inDone, todayIso)) {
      overdue += 1;
    }
    if (
      !inDone &&
      (normalized.priority === "high" || normalized.priority === "urgent")
    ) {
      highPriority += 1;
    }
  }

  return { total, done, completionPct, overdue, highPriority };
};

export const hasActiveFilters = (filters: BoardFilters): boolean =>
  filters.query.trim().length > 0 ||
  filters.priority !== "all" ||
  filters.tag !== "all" ||
  filters.overdueOnly;

const isColumnId = (columns: Column[], id: string) =>
  columns.some((column) => column.id === id);

const findColumnId = (columns: Column[], id: string) => {
  if (isColumnId(columns, id)) {
    return id;
  }
  return columns.find((column) => column.cardIds.includes(id))?.id;
};

export const moveCard = (
  columns: Column[],
  activeId: string,
  overId: string
): Column[] => {
  const activeColumnId = findColumnId(columns, activeId);
  const overColumnId = findColumnId(columns, overId);

  if (!activeColumnId || !overColumnId) {
    return columns;
  }

  const activeColumn = columns.find((column) => column.id === activeColumnId);
  const overColumn = columns.find((column) => column.id === overColumnId);

  if (!activeColumn || !overColumn) {
    return columns;
  }

  const isOverColumn = isColumnId(columns, overId);

  if (activeColumnId === overColumnId) {
    if (isOverColumn) {
      const nextCardIds = activeColumn.cardIds.filter(
        (cardId) => cardId !== activeId
      );
      nextCardIds.push(activeId);
      return columns.map((column) =>
        column.id === activeColumnId
          ? { ...column, cardIds: nextCardIds }
          : column
      );
    }

    const oldIndex = activeColumn.cardIds.indexOf(activeId);
    const newIndex = activeColumn.cardIds.indexOf(overId);

    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
      return columns;
    }

    const nextCardIds = [...activeColumn.cardIds];
    nextCardIds.splice(oldIndex, 1);
    nextCardIds.splice(newIndex, 0, activeId);

    return columns.map((column) =>
      column.id === activeColumnId
        ? { ...column, cardIds: nextCardIds }
        : column
    );
  }

  const activeIndex = activeColumn.cardIds.indexOf(activeId);
  if (activeIndex === -1) {
    return columns;
  }

  const nextActiveCardIds = [...activeColumn.cardIds];
  nextActiveCardIds.splice(activeIndex, 1);

  const nextOverCardIds = [...overColumn.cardIds];
  if (isOverColumn) {
    nextOverCardIds.push(activeId);
  } else {
    const overIndex = overColumn.cardIds.indexOf(overId);
    const insertIndex = overIndex === -1 ? nextOverCardIds.length : overIndex;
    nextOverCardIds.splice(insertIndex, 0, activeId);
  }

  return columns.map((column) => {
    if (column.id === activeColumnId) {
      return { ...column, cardIds: nextActiveCardIds };
    }
    if (column.id === overColumnId) {
      return { ...column, cardIds: nextOverCardIds };
    }
    return column;
  });
};

export const createId = (prefix: string) => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36);
  return `${prefix}-${randomPart}${timePart}`;
};
