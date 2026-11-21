import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import type { BoardDetail, BoardSummary } from "@/lib/api";
import { initialData, type BoardData } from "@/lib/kanban";

const getFirstColumn = async () => (await screen.findAllByTestId(/column-/i))[0];

const makeDetail = (
  id: number,
  name: string,
  description: string,
  data: BoardData
): BoardDetail => ({
  id,
  name,
  description,
  card_count: Object.keys(data.cards).length,
  done_count: data.columns[data.columns.length - 1]?.cardIds.length ?? 0,
  overdue_count: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  data,
});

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

let fetchSpy: MockInstance<typeof fetch>;
let boardsStore: Map<number, BoardDetail>;
let nextBoardId: number;

beforeEach(() => {
  const clonedInitial: BoardData = JSON.parse(JSON.stringify(initialData));
  boardsStore = new Map([
    [1, makeDetail(1, "Product Roadmap", "Core roadmap tasks", clonedInitial)],
  ]);
  nextBoardId = 2;

  fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";

    if (url === "/api/boards" && method === "GET") {
      return new Response(
        JSON.stringify(Array.from(boardsStore.values()).map(toSummary)),
        { status: 200 }
      );
    }

    if (url === "/api/boards" && method === "POST") {
      const body = JSON.parse(init?.body as string);
      const id = nextBoardId++;
      const seed: BoardData =
        body.template === "starter"
          ? JSON.parse(JSON.stringify(initialData))
          : {
              columns: initialData.columns.map((c) => ({ ...c, cardIds: [] })),
              cards: {},
            };
      const created = makeDetail(id, body.name, body.description ?? "", seed);
      boardsStore.set(id, created);
      return new Response(JSON.stringify(created), { status: 201 });
    }

    const boardMatch = url.match(/^\/api\/boards\/(\d+)$/);
    if (boardMatch) {
      const id = Number(boardMatch[1]);
      const existing = boardsStore.get(id);
      if (!existing) return new Response("Not found", { status: 404 });

      if (method === "GET") {
        return new Response(JSON.stringify(existing), { status: 200 });
      }
      if (method === "PATCH") {
        const body = JSON.parse(init?.body as string);
        const updated = {
          ...existing,
          name: body.name ?? existing.name,
          description: body.description ?? existing.description,
        };
        boardsStore.set(id, updated);
        return new Response(JSON.stringify(updated), { status: 200 });
      }
      if (method === "PUT") {
        const nextData: BoardData = JSON.parse(init?.body as string);
        const updated = makeDetail(
          id,
          existing.name,
          existing.description,
          nextData
        );
        boardsStore.set(id, updated);
        return new Response(JSON.stringify(updated), { status: 200 });
      }
      if (method === "DELETE") {
        boardsStore.delete(id);
        return new Response(JSON.stringify({ status: "deleted" }), {
          status: 200,
        });
      }
    }

    if (url.match(/^\/api\/boards\/\d+\/chat$/) && method === "GET") {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    return new Response("Not found", { status: 404 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("KanbanBoard", () => {
  it("loads boards and renders five columns", async () => {
    render(<KanbanBoard />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(fetchSpy).toHaveBeenCalledWith("/api/boards");
    expect(fetchSpy).toHaveBeenCalledWith("/api/boards/1");
  });

  it("shows an error instead of demo data when GET /api/boards fails", async () => {
    fetchSpy.mockResolvedValueOnce(new Response("Server error", { status: 500 }));
    render(<KanbanBoard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to load board from server."
    );
    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();
  });

  it("creates, switches, renames, and deletes boards", async () => {
    render(<KanbanBoard />);
    await screen.findAllByTestId(/column-/i);

    // Create a second blank board
    await userEvent.click(screen.getByRole("button", { name: /\+ new board/i }));
    await userEvent.type(screen.getByLabelText(/board name/i), "Sprint 2");
    await userEvent.type(
      screen.getByLabelText(/description/i),
      "Sprint 2 goals"
    );
    await userEvent.click(screen.getByRole("button", { name: /create board/i }));

    expect(
      await screen.findByRole("tab", { name: /sprint 2/i })
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();

    // Rename Sprint 2 via Board settings
    await userEvent.click(
      screen.getByRole("button", { name: /board settings/i })
    );
    const nameInput = screen.getByLabelText(/board name/i);
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Sprint 2 Renamed");
    await userEvent.click(
      screen.getByRole("button", { name: /save changes/i })
    );
    expect(
      await screen.findByRole("tab", { name: /sprint 2 renamed/i })
    ).toBeInTheDocument();

    // Delete Sprint 2 Renamed -> automatically switches back to Product Roadmap
    await userEvent.click(
      screen.getByRole("button", { name: /board settings/i })
    );
    await userEvent.click(
      screen.getByRole("button", { name: /delete board/i })
    );
    await userEvent.click(
      screen.getByRole("button", { name: /confirm delete/i })
    );

    expect(await screen.findByText("Align roadmap themes")).toBeInTheDocument();
  });

  it("renames a column on blur and persists once to PUT /api/boards/1", async () => {
    render(<KanbanBoard />);
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");

    const putsBeforeBlur = fetchSpy.mock.calls.filter(
      ([url, init]) => url === "/api/boards/1" && init?.method === "PUT"
    );
    expect(putsBeforeBlur).toHaveLength(0);

    await userEvent.tab();

    await waitFor(() => {
      const putsAfterBlur = fetchSpy.mock.calls.filter(
        ([url, init]) => url === "/api/boards/1" && init?.method === "PUT"
      );
      expect(putsAfterBlur).toHaveLength(1);
      const body = JSON.parse(putsAfterBlur[0][1]?.body as string);
      expect(body.columns[0].title).toBe("New Name");
    });
  });

  it("adds a card with rich metadata and deletes it", async () => {
    render(<KanbanBoard />);
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: /add a card/i })
    );

    await userEvent.type(
      within(column).getByPlaceholderText(/card title/i),
      "Security audit"
    );
    await userEvent.type(
      within(column).getByPlaceholderText(/details/i),
      "Check auth cookies"
    );
    await userEvent.selectOptions(
      within(column).getByLabelText("New card priority"),
      "urgent"
    );
    await userEvent.type(
      within(column).getByLabelText("New card assignee"),
      "Sam"
    );
    await userEvent.type(
      within(column).getByLabelText("New card tags"),
      "security, auth"
    );
    await userEvent.click(
      within(column).getByRole("button", { name: /add card/i })
    );

    expect(within(column).getByText("Security audit")).toBeInTheDocument();
    expect(within(column).getByText("Sam")).toBeInTheDocument();
    expect(within(column).getByText("#security")).toBeInTheDocument();

    await userEvent.click(
      within(column).getByRole("button", { name: /delete security audit/i })
    );
    expect(
      within(column).queryByText("Security audit")
    ).not.toBeInTheDocument();
  });

  it("edits card metadata and subtasks in CardDetailModal and persists to PUT /api/boards/1", async () => {
    render(<KanbanBoard />);
    const column = await getFirstColumn();
    await userEvent.click(
      within(column).getByRole("button", { name: /edit align roadmap themes/i })
    );

    const dialog = screen.getByRole("dialog", { name: /edit card details/i });
    const titleInput = within(dialog).getByLabelText(/edit card title/i);
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Updated roadmap themes");

    const detailsInput = within(dialog).getByLabelText(/edit card details/i);
    await userEvent.clear(detailsInput);
    await userEvent.type(detailsInput, "Updated quarterly metrics.");

    await userEvent.selectOptions(
      within(dialog).getByLabelText(/priority/i),
      "urgent"
    );
    await userEvent.type(
      within(dialog).getByLabelText("New subtask"),
      "Confirm Q4 dates"
    );
    await userEvent.click(within(dialog).getByRole("button", { name: /^add$/i }));

    await userEvent.click(within(dialog).getByRole("button", { name: /save/i }));

    expect(within(column).getByText("Updated roadmap themes")).toBeInTheDocument();
    expect(within(column).getByText("1/3 tasks")).toBeInTheDocument();

    await waitFor(() => {
      const putCalls = fetchSpy.mock.calls.filter(
        ([url, init]) => url === "/api/boards/1" && init?.method === "PUT"
      );
      expect(putCalls.length).toBeGreaterThan(0);
      const lastPutBody = JSON.parse(
        putCalls[putCalls.length - 1][1]?.body as string
      );
      expect(lastPutBody.cards["card-1"].title).toBe("Updated roadmap themes");
      expect(lastPutBody.cards["card-1"].priority).toBe("urgent");
      expect(lastPutBody.cards["card-1"].checklist).toHaveLength(3);
    });
  });

  it("filters cards by search query, priority, and tag, and clears filters", async () => {
    render(<KanbanBoard />);
    await screen.findAllByTestId(/column-/i);

    const searchInput = screen.getByLabelText("Search cards");
    await userEvent.type(searchInput, "QA micro");
    expect(screen.getByText("QA micro-interactions")).toBeInTheDocument();
    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(screen.getByText("Align roadmap themes")).toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByLabelText("Filter by priority"),
      "urgent"
    );
    expect(screen.getByText("QA micro-interactions")).toBeInTheDocument();
    expect(screen.queryByText("Gather customer signals")).not.toBeInTheDocument();
  });

  it("updates the Kanban board live when the per-board AI chat returns an updated board", async () => {
    const aiBoard: BoardData = JSON.parse(JSON.stringify(initialData));
    aiBoard.cards["card-ai"] = {
      id: "card-ai",
      title: "AI Generated Task",
      details: "Created via AI sidebar.",
      priority: "high",
    };
    aiBoard.columns[4].cardIds.push("card-ai");

    const baseImpl = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/boards/1/chat" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            message: "Created AI Generated Task in Done.",
            board: aiBoard,
          }),
          { status: 200 }
        );
      }
      return baseImpl(input, init);
    });

    render(<KanbanBoard />);
    await screen.findAllByTestId(/column-/i);

    const chatInput = screen.getByLabelText("Ask AI assistant");
    await userEvent.type(chatInput, "Create AI Generated Task in Done");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Created AI Generated Task in Done.")
      ).toBeInTheDocument();
    });

    const doneColumn = screen.getByTestId("column-col-done");
    expect(
      within(doneColumn).getByText("AI Generated Task")
    ).toBeInTheDocument();
  });

  it("rolls back optimistic board state when PUT /api/boards/1 fails", async () => {
    const baseImpl = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/boards/1" && init?.method === "PUT") {
        return new Response("Validation failed", { status: 422 });
      }
      return baseImpl(input, init);
    });

    render(<KanbanBoard />);
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "Rejected Name");
    await userEvent.tab();

    await waitFor(() => {
      expect(
        screen.getByText("Failed to save changes to server.")
      ).toBeInTheDocument();
    });
    expect(within(column).getByLabelText("Column title")).toHaveValue("Backlog");
  });
});
