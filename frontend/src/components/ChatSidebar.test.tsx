import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatSidebar } from "@/components/ChatSidebar";
import { initialData, type BoardData } from "@/lib/kanban";

describe("ChatSidebar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends user messages, renders assistant replies, and passes conversation history", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "There are 2 cards in Backlog.",
            board: null,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "I moved Align roadmap themes to Review.",
            board: null,
          }),
          { status: 200 }
        )
      );

    render(<ChatSidebar />);

    const input = screen.getByLabelText("Ask AI assistant");
    const sendButton = screen.getByRole("button", { name: /send/i });

    await userEvent.type(input, "How many cards in Backlog?");
    await userEvent.click(sendButton);

    expect(screen.getByText("How many cards in Backlog?")).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText("There are 2 cards in Backlog.")
      ).toBeInTheDocument();
    });

    await userEvent.type(input, "Move Align roadmap themes to Review");
    await userEvent.click(sendButton);

    await waitFor(() => {
      expect(
        screen.getByText("I moved Align roadmap themes to Review.")
      ).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const secondCallInit = fetchSpy.mock.calls[1][1];
    const secondPayload = JSON.parse(secondCallInit?.body as string);
    expect(secondPayload).toEqual({
      message: "Move Align roadmap themes to Review",
      history: [
        { role: "user", content: "How many cards in Backlog?" },
        { role: "assistant", content: "There are 2 cards in Backlog." },
      ],
    });
  });

  it("loads, sends, and clears persisted chat messages when boardId is provided", async () => {
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/api/boards/5/chat" && (!init?.method || init.method === "GET")) {
          return new Response(
            JSON.stringify([
              {
                id: 1,
                role: "user",
                content: "Saved question",
                created_at: "2026-01-01T00:00:00Z",
              },
              {
                id: 2,
                role: "assistant",
                content: "Saved answer",
                created_at: "2026-01-01T00:00:01Z",
              },
            ]),
            { status: 200 }
          );
        }
        if (url === "/api/boards/5/chat" && init?.method === "POST") {
          return new Response(
            JSON.stringify({ message: "Fresh reply", board: null }),
            { status: 200 }
          );
        }
        if (url === "/api/boards/5/chat" && init?.method === "DELETE") {
          return new Response(JSON.stringify({ status: "cleared" }), {
            status: 200,
          });
        }
        return new Response("Not found", { status: 404 });
      });

    render(<ChatSidebar boardId={5} boardName="Sprint 5" />);

    expect(await screen.findByText("Saved question")).toBeInTheDocument();
    expect(screen.getByText("Saved answer")).toBeInTheDocument();
    expect(screen.getByText("Scoped to Sprint 5")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Ask AI assistant"), "Next step?");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(await screen.findByText("Fresh reply")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /clear chat history/i })
    );
    await waitFor(() => {
      expect(screen.queryByText("Saved question")).not.toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/boards/5/chat",
      expect.objectContaining({ method: "DELETE" })
    );
  });

  it("calls onBoardUpdate when the AI returns an updated board", async () => {
    const updatedBoard: BoardData = JSON.parse(JSON.stringify(initialData));
    updatedBoard.cards["card-99"] = {
      id: "card-99",
      title: "AI Added Card",
      details: "From structured output",
    };
    updatedBoard.columns[0].cardIds.push("card-99");

    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Added AI Added Card to Backlog.",
          board: updatedBoard,
        }),
        { status: 200 }
      )
    );

    const onBoardUpdate = vi.fn();
    render(<ChatSidebar onBoardUpdate={onBoardUpdate} />);

    await userEvent.type(
      screen.getByLabelText("Ask AI assistant"),
      "Add AI Added Card"
    );
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(onBoardUpdate).toHaveBeenCalledWith(updatedBoard);
    });
  });

  it("displays an error alert if the chat API request fails", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: "OpenRouter request failed" }),
        { status: 502 }
      )
    );

    render(<ChatSidebar />);

    await userEvent.type(screen.getByLabelText("Ask AI assistant"), "Hello");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "OpenRouter request failed"
      );
    });
  });

  it("preserves chat messages when hidden and reopened", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Kept in history.",
          board: null,
        }),
        { status: 200 }
      )
    );

    const { rerender } = render(<ChatSidebar isOpen={true} />);

    await userEvent.type(screen.getByLabelText("Ask AI assistant"), "Remember me");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText("Kept in history.")).toBeInTheDocument();
    });

    rerender(<ChatSidebar isOpen={false} />);
    expect(screen.getByTestId("chat-sidebar")).toHaveClass("hidden");

    rerender(<ChatSidebar isOpen={true} />);
    expect(screen.getByTestId("chat-sidebar")).not.toHaveClass("hidden");
    expect(screen.getByText("Remember me")).toBeInTheDocument();
    expect(screen.getByText("Kept in history.")).toBeInTheDocument();
  });
});
