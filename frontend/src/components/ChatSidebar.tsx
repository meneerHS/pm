"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import clsx from "clsx";
import {
  clearBoardChat,
  fetchBoardChat,
  sendBoardChatMessage,
  sendChatMessage,
  UnauthorizedError,
  type ChatMessage,
} from "@/lib/api";
import type { BoardData } from "@/lib/kanban";

type ChatSidebarProps = {
  boardId?: number | null;
  boardName?: string;
  isOpen?: boolean;
  onBoardUpdate?: (board: BoardData) => void;
  onLoadingChange?: (isLoading: boolean) => void;
  onUnauthorized?: () => void;
  onClose?: () => void;
};

export const ChatSidebar = ({
  boardId,
  boardName,
  isOpen = true,
  onBoardUpdate,
  onLoadingChange,
  onUnauthorized,
  onClose,
}: ChatSidebarProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const onUnauthorizedRef = useRef(onUnauthorized);
  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  useEffect(() => {
    if (boardId === undefined || boardId === null) {
      return;
    }
    let active = true;
    setIsLoadingHistory(true);
    setError(null);
    fetchBoardChat(boardId)
      .then((stored) => {
        if (!active) return;
        setMessages(
          stored.map((item) => ({ role: item.role, content: item.content }))
        );
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof UnauthorizedError) {
          onUnauthorizedRef.current?.();
          return;
        }
        setMessages([]);
      })
      .finally(() => {
        if (active) setIsLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [boardId]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, isLoading]);

  const handleClear = async () => {
    if (isLoading) return;
    setError(null);
    if (boardId !== undefined && boardId !== null) {
      try {
        await clearBoardChat(boardId);
        setMessages([]);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          onUnauthorized?.();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to clear chat history"
        );
      }
    } else {
      setMessages([]);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) {
      return;
    }

    const historySnapshot = messages.slice(-20).map((msg) => ({
      role: msg.role,
      content: msg.content.slice(0, 2000),
    }));
    const userMessage: ChatMessage = { role: "user", content: trimmed };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setError(null);
    setIsLoading(true);
    onLoadingChange?.(true);

    try {
      const response =
        boardId !== undefined && boardId !== null
          ? await sendBoardChatMessage(boardId, trimmed, historySnapshot)
          : await sendChatMessage(trimmed, historySnapshot);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: response.message },
      ]);
      if (response.board) {
        onBoardUpdate?.(response.board);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to get AI response"
      );
    } finally {
      setIsLoading(false);
      onLoadingChange?.(false);
    }
  };

  return (
    <aside
      data-testid="chat-sidebar"
      aria-label="AI Chat Sidebar"
      aria-hidden={!isOpen}
      className={clsx(
        "flex h-[680px] w-full flex-col rounded-2xl border border-[var(--stroke)] bg-white/95 shadow-[0_8px_24px_rgba(3,33,71,0.06)] backdrop-blur lg:sticky lg:top-5 lg:h-[calc(100vh-132px)] lg:min-h-[520px] lg:w-[320px] xl:w-[350px] lg:shrink-0",
        !isOpen && "hidden"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--stroke)] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-6 w-1.5 shrink-0 rounded-full bg-[var(--accent-yellow)]" />
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-bold text-[var(--navy-dark)]">
              AI Assistant
            </h2>
            <p className="truncate text-[11px] text-[var(--gray-text)]">
              {boardName
                ? `Scoped to ${boardName}`
                : "Ask questions or create, edit, and move cards."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={isLoading}
              aria-label="Clear chat history"
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-red-600 disabled:opacity-50"
            >
              Clear
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI chat"
              title="Close AI chat"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <line x1="18" x2="6" y1="6" y2="18" />
                <line x1="6" x2="18" y1="6" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div
        ref={messagesContainerRef}
        data-testid="chat-messages"
        className="flex-1 space-y-3 overflow-y-auto p-4"
      >
        {isLoadingHistory ? (
          <p className="text-xs text-[var(--gray-text)]">
            Loading chat history...
          </p>
        ) : (
          messages.length === 0 &&
          !isLoading && (
            <div className="rounded-xl border border-dashed border-[var(--stroke)] bg-[var(--surface)] p-4 text-xs leading-relaxed text-[var(--gray-text)]">
              <p className="font-semibold text-[var(--navy-dark)]">
                How can I help with your board?
              </p>
              <p className="mt-1">
                Try asking: &ldquo;Create a high-priority card titled Launch MVP
                in Done&rdquo; or &ldquo;Move Align roadmap themes to
                Review&rdquo;.
              </p>
            </div>
          )
        )}

        {messages.map((msg, index) => (
          <div
            key={`${msg.role}-${index}`}
            className={clsx(
              "flex flex-col",
              msg.role === "user" ? "items-end" : "items-start"
            )}
          >
            <span className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--gray-text)]">
              {msg.role === "user" ? "You" : "AI"}
            </span>
            <div
              data-testid={`chat-message-${msg.role}`}
              className={clsx(
                "max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed",
                msg.role === "user"
                  ? "bg-[var(--primary-blue)] text-white"
                  : "border border-[var(--stroke)] bg-[var(--surface)] text-[var(--navy-dark)]"
              )}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--primary-blue)]"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent-yellow)]" />
            <span>AI is thinking...</span>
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
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--stroke)] p-3.5"
      >
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask AI to update the board..."
          aria-label="Ask AI assistant"
          maxLength={2000}
          disabled={isLoading || isLoadingHistory}
          className="min-w-0 flex-1 rounded-xl border border-[var(--stroke)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] focus:bg-white disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isLoading || isLoadingHistory || !input.trim()}
          className="shrink-0 rounded-xl bg-[var(--secondary-purple)] px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </aside>
  );
};
