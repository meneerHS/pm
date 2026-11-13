import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { initialData } from "@/lib/kanban";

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
        return new Response(JSON.stringify({ username: "user" }), {
          status: 200,
        });
      }
      if (url === "/api/board") {
        return new Response(JSON.stringify(initialData), {
          status: 200,
        });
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
});
