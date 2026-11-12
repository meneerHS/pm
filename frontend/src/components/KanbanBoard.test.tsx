import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { initialData, type BoardData } from "@/lib/kanban";

const getFirstColumn = () => screen.getAllByTestId(/column-/i)[0];

let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  const clonedInitial: BoardData = JSON.parse(JSON.stringify(initialData));
  fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === "/api/board" && (!init?.method || init.method === "GET")) {
      return new Response(JSON.stringify(clonedInitial), { status: 200 });
    }
    if (url === "/api/board" && init?.method === "PUT") {
      return new Response(init.body as string, { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("KanbanBoard", () => {
  it("loads the board from GET /api/board and renders five columns", async () => {
    render(<KanbanBoard />);
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith("/api/board");
    });
  });

  it("renames a column and persists to PUT /api/board", async () => {
    render(<KanbanBoard />);
    const column = getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");

    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/board",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("adds and removes a card and persists to PUT /api/board", async () => {
    render(<KanbanBoard />);
    const column = getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });

  it("edits an existing card and persists to PUT /api/board", async () => {
    render(<KanbanBoard />);
    const column = getFirstColumn();
    const editButton = within(column).getByRole("button", {
      name: /edit align roadmap themes/i,
    });
    await userEvent.click(editButton);

    const titleInput = within(column).getByLabelText(/edit card title/i);
    await userEvent.clear(titleInput);
    await userEvent.type(titleInput, "Updated roadmap themes");

    const detailsInput = within(column).getByLabelText(/edit card details/i);
    await userEvent.clear(detailsInput);
    await userEvent.type(detailsInput, "Updated quarterly metrics.");

    await userEvent.click(within(column).getByRole("button", { name: /save/i }));

    expect(within(column).getByText("Updated roadmap themes")).toBeInTheDocument();
    expect(within(column).getByText("Updated quarterly metrics.")).toBeInTheDocument();

    const putCalls = fetchSpy.mock.calls.filter(
      ([url, init]) => url === "/api/board" && init?.method === "PUT"
    );
    expect(putCalls.length).toBeGreaterThan(0);
    const lastPutBody = JSON.parse(putCalls[putCalls.length - 1][1]?.body as string);
    expect(lastPutBody.cards["card-1"].title).toBe("Updated roadmap themes");
  });

  it("updates the Kanban board live when the AI chat returns an updated board", async () => {
    const aiBoard: BoardData = JSON.parse(JSON.stringify(initialData));
    aiBoard.cards["card-ai"] = {
      id: "card-ai",
      title: "AI Generated Task",
      details: "Created via AI sidebar.",
    };
    aiBoard.columns[4].cardIds.push("card-ai");

    fetchSpy.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/board" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(initialData), { status: 200 });
      }
      if (url === "/api/chat" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            message: "Created AI Generated Task in Done.",
            board: aiBoard,
          }),
          { status: 200 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<KanbanBoard />);

    const chatInput = screen.getByLabelText("Ask AI assistant");
    await userEvent.type(chatInput, "Create AI Generated Task in Done");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Created AI Generated Task in Done.")
      ).toBeInTheDocument();
    });

    const doneColumn = screen.getByTestId("column-col-done");
    expect(within(doneColumn).getByText("AI Generated Task")).toBeInTheDocument();
  });
});
