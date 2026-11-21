import { describe, expect, it } from "vitest";
import {
  cardMatchesFilters,
  collectBoardTags,
  computeBoardStats,
  DEFAULT_FILTERS,
  hasActiveFilters,
  initialData,
  isCardOverdue,
  moveCard,
  normalizeCard,
  type BoardData,
  type Column,
} from "@/lib/kanban";

describe("moveCard", () => {
  const baseColumns: Column[] = [
    { id: "col-a", title: "A", cardIds: ["card-1", "card-2"] },
    { id: "col-b", title: "B", cardIds: ["card-3"] },
  ];

  it("reorders cards in the same column", () => {
    const result = moveCard(baseColumns, "card-2", "card-1");
    expect(result[0].cardIds).toEqual(["card-2", "card-1"]);
  });

  it("moves a card to another column", () => {
    const result = moveCard(baseColumns, "card-1", "card-3");
    expect(result[0].cardIds).toEqual(["card-2"]);
    expect(result[1].cardIds).toEqual(["card-1", "card-3"]);
  });

  it("drops a card to the end of a column", () => {
    const result = moveCard(baseColumns, "card-1", "col-b");
    expect(result[0].cardIds).toEqual(["card-2"]);
    expect(result[1].cardIds).toEqual(["card-3", "card-1"]);
  });
});

describe("rich card helpers and filters", () => {
  it("normalizes legacy cards with defaults", () => {
    const normalized = normalizeCard({
      id: "legacy-1",
      title: "Legacy",
      details: "Old card",
    });
    expect(normalized.priority).toBe("medium");
    expect(normalized.dueDate).toBeNull();
    expect(normalized.tags).toEqual([]);
    expect(normalized.assignee).toBe("");
    expect(normalized.checklist).toEqual([]);
  });

  it("detects overdue cards only when not in Done column", () => {
    const pastCard = {
      id: "c1",
      title: "Past",
      details: "",
      dueDate: "2026-01-01",
    };
    const futureCard = {
      id: "c2",
      title: "Future",
      details: "",
      dueDate: "2027-01-01",
    };
    expect(isCardOverdue(pastCard, false, "2026-06-01")).toBe(true);
    expect(isCardOverdue(pastCard, true, "2026-06-01")).toBe(false);
    expect(isCardOverdue(futureCard, false, "2026-06-01")).toBe(false);
  });

  it("filters cards by query, priority, tag, and overdue flag", () => {
    const card = {
      id: "c1",
      title: "Ship multi-board API",
      details: "Implement endpoints",
      priority: "urgent" as const,
      dueDate: "2025-05-01",
      tags: ["backend", "api"],
      assignee: "Jordan",
      checklist: [{ id: "k1", text: "Write migration", done: false }],
    };

    expect(cardMatchesFilters(card, DEFAULT_FILTERS, false, "2026-06-01")).toBe(
      true
    );
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, query: "migration" },
        false,
        "2026-06-01"
      )
    ).toBe(true);
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, query: "jordan" },
        false,
        "2026-06-01"
      )
    ).toBe(true);
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, priority: "low" },
        false,
        "2026-06-01"
      )
    ).toBe(false);
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, tag: "API" },
        false,
        "2026-06-01"
      )
    ).toBe(true);
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, overdueOnly: true },
        false,
        "2026-06-01"
      )
    ).toBe(true);
    expect(
      cardMatchesFilters(
        card,
        { ...DEFAULT_FILTERS, overdueOnly: true },
        true,
        "2026-06-01"
      )
    ).toBe(false);
  });

  it("collects unique sorted tags and computes board stats", () => {
    const board: BoardData = JSON.parse(JSON.stringify(initialData));
    board.cards["card-1"].dueDate = "2025-01-01";
    const tags = collectBoardTags(board);
    expect(tags).toContain("strategy");
    expect(tags).toContain("qa");
    expect(tags).toEqual([...tags].sort((a, b) => a.localeCompare(b)));

    const stats = computeBoardStats(board, "2026-06-01");
    expect(stats.total).toBe(8);
    expect(stats.done).toBe(2);
    expect(stats.completionPct).toBe(25);
    expect(stats.overdue).toBe(1);
    expect(stats.highPriority).toBe(3);

    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, query: "qa" })).toBe(true);
  });
});
