import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { initialData } from "@/lib/kanban";

const adminProfile = {
  id: 1,
  username: "user",
  display_name: "Workspace Admin",
  email: "",
  role: "admin" as const,
  created_at: "2026-01-01T00:00:00Z",
};

const sampleBoardSummary = {
  id: 1,
  name: "Product Roadmap",
  description: "Core roadmap",
  card_count: 8,
  done_count: 2,
  overdue_count: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Authentication flow", () => {
  it("renders the login form when unauthenticated and shows error on wrong credentials", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), {
          status: 401,
        });
      }
      if (url === "/api/auth/login") {
        return new Response(
          JSON.stringify({ detail: "Invalid username or password" }),
          { status: 401 }
        );
      }
      return new Response("Not found", { status: 404 });
    });

    render(<Home />);

    expect(
      await screen.findByRole("heading", { name: /sign in to kanban studio/i })
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/username/i), "user");
    await userEvent.type(screen.getByLabelText(/password/i), "wrongpass");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid username or password"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("logs in with valid credentials and logs out back to login screen", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), {
          status: 401,
        });
      }
      if (url === "/api/auth/login") {
        return new Response(JSON.stringify(adminProfile), { status: 200 });
      }
      if (url === "/api/boards") {
        return new Response(JSON.stringify([sampleBoardSummary]), {
          status: 200,
        });
      }
      if (url === "/api/boards/1") {
        return new Response(
          JSON.stringify({ ...sampleBoardSummary, data: initialData }),
          { status: 200 }
        );
      }
      if (url === "/api/boards/1/chat") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === "/api/auth/logout") {
        return new Response(JSON.stringify({ status: "logged_out" }), {
          status: 200,
        });
      }
      return new Response("Not found", { status: 404 });
    });

    render(<Home />);

    expect(
      await screen.findByRole("heading", { name: /sign in to kanban studio/i })
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/username/i), "user");
    await userEvent.type(screen.getByLabelText(/password/i), "password");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { name: "Kanban Studio" })
    ).toBeInTheDocument();

    const logoutButton = screen.getByRole("button", { name: /log out/i });
    await userEvent.click(logoutButton);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /sign in to kanban studio/i })
      ).toBeInTheDocument();
    });
  });

  it("switches to Create account tab and registers a new member", async () => {
    const newProfile = {
      id: 2,
      username: "alex_pm",
      display_name: "Alex Morgan",
      email: "alex@example.com",
      role: "member" as const,
      created_at: "2026-01-02T00:00:00Z",
    };

    const fetchMock = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/auth/me") {
        return new Response(JSON.stringify({ detail: "Not authenticated" }), {
          status: 401,
        });
      }
      if (url === "/api/auth/register") {
        return new Response(JSON.stringify(newProfile), { status: 201 });
      }
      if (url === "/api/boards") {
        return new Response(JSON.stringify([sampleBoardSummary]), {
          status: 200,
        });
      }
      if (url === "/api/boards/1") {
        return new Response(
          JSON.stringify({ ...sampleBoardSummary, data: initialData }),
          { status: 200 }
        );
      }
      if (url === "/api/boards/1/chat") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    });

    render(<Home />);

    await screen.findByRole("heading", { name: /sign in to kanban studio/i });
    await userEvent.click(screen.getByRole("tab", { name: /create account/i }));

    expect(
      screen.getByRole("heading", { name: /create your account/i })
    ).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/^username/i), "alex_pm");
    await userEvent.type(screen.getByLabelText(/display name/i), "Alex Morgan");
    await userEvent.type(screen.getByLabelText(/email/i), "alex@example.com");
    await userEvent.type(screen.getByLabelText(/password/i), "secret123");
    await userEvent.click(
      screen.getByRole("button", { name: /create account/i })
    );

    expect(
      await screen.findByRole("heading", { name: "Kanban Studio" })
    ).toBeInTheDocument();
    expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/register",
      expect.objectContaining({ method: "POST" })
    );
  });
});
