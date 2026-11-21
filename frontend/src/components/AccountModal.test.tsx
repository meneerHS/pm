import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountModal } from "@/components/AccountModal";
import type { AdminUserView, UserProfile } from "@/lib/api";

const adminUser: UserProfile = {
  id: 1,
  username: "user",
  display_name: "Workspace Admin",
  email: "admin@example.com",
  role: "admin",
  created_at: "2026-01-01T00:00:00Z",
};

const memberUser: UserProfile = {
  id: 2,
  username: "member1",
  display_name: "Member One",
  email: "m1@example.com",
  role: "member",
  created_at: "2026-01-02T00:00:00Z",
};

describe("AccountModal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates profile, changes password, and deletes account for a member", async () => {
    const onUserChange = vi.fn();
    const onAccountDeleted = vi.fn();

    vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/users/me" && init?.method === "PATCH") {
        const body = JSON.parse(init.body as string);
        return new Response(
          JSON.stringify({ ...memberUser, ...body }),
          { status: 200 }
        );
      }
      if (url === "/api/users/me/password" && init?.method === "POST") {
        return new Response(JSON.stringify({ status: "password_updated" }), {
          status: 200,
        });
      }
      if (url === "/api/users/me" && init?.method === "DELETE") {
        return new Response(JSON.stringify({ status: "deleted" }), {
          status: 200,
        });
      }
      return new Response("Not found", { status: 404 });
    });

    render(
      <AccountModal
        user={memberUser}
        onUserChange={onUserChange}
        onAccountDeleted={onAccountDeleted}
        onClose={vi.fn()}
      />
    );

    // Non-admin should not see Manage Users tab
    expect(
      screen.queryByRole("button", { name: /manage users/i })
    ).not.toBeInTheDocument();

    const nameInput = screen.getByLabelText(/display name/i);
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Member Updated");
    await userEvent.click(screen.getByRole("button", { name: /save profile/i }));

    expect(await screen.findByText("Profile updated.")).toBeInTheDocument();
    expect(onUserChange).toHaveBeenCalledWith(
      expect.objectContaining({ display_name: "Member Updated" })
    );

    await userEvent.type(screen.getByLabelText(/current password/i), "oldpass");
    await userEvent.type(screen.getByLabelText(/new password/i), "newpass123");
    await userEvent.click(
      screen.getByRole("button", { name: /update password/i })
    );
    expect(await screen.findByText("Password updated.")).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText(/confirm password to delete account/i),
      "newpass123"
    );
    await userEvent.click(
      screen.getByRole("button", { name: /delete my account/i })
    );
    await waitFor(() => {
      expect(onAccountDeleted).toHaveBeenCalled();
    });
  });

  it("lets admins list, create, toggle role, and delete users", async () => {
    let usersList: AdminUserView[] = [
      { ...adminUser, board_count: 2 },
      { ...memberUser, board_count: 1 },
    ];

    vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/users" && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(usersList), { status: 200 });
      }
      if (url === "/api/users" && init?.method === "POST") {
        const body = JSON.parse(init.body as string);
        const created: AdminUserView = {
          id: 3,
          username: body.username,
          display_name: body.display_name || body.username,
          email: body.email || "",
          role: body.role,
          created_at: "2026-01-03T00:00:00Z",
          board_count: 1,
        };
        usersList = [...usersList, created];
        return new Response(JSON.stringify(created), { status: 201 });
      }
      if (url === "/api/users/2" && init?.method === "PATCH") {
        const body = JSON.parse(init.body as string);
        usersList = usersList.map((u) =>
          u.id === 2 ? { ...u, role: body.role } : u
        );
        return new Response(JSON.stringify(usersList[1]), { status: 200 });
      }
      if (url === "/api/users/3" && init?.method === "DELETE") {
        usersList = usersList.filter((u) => u.id !== 3);
        return new Response(JSON.stringify({ status: "deleted" }), {
          status: 200,
        });
      }
      return new Response("Not found", { status: 404 });
    });

    render(
      <AccountModal
        user={adminUser}
        onUserChange={vi.fn()}
        onAccountDeleted={vi.fn()}
        onClose={vi.fn()}
      />
    );

    await userEvent.click(screen.getByRole("button", { name: /manage users/i }));
    expect(await screen.findByTestId("user-row-member1")).toBeInTheDocument();

    // Create user
    await userEvent.type(screen.getByLabelText("New user username"), "sara_dev");
    await userEvent.type(screen.getByLabelText("New user password"), "password123");
    await userEvent.type(screen.getByLabelText("New user display name"), "Sara Dev");
    await userEvent.click(screen.getByRole("button", { name: /create user/i }));

    expect(await screen.findByTestId("user-row-sara_dev")).toBeInTheDocument();

    // Toggle member1 role to admin
    const memberRow = screen.getByTestId("user-row-member1");
    await userEvent.click(
      within(memberRow).getByRole("button", { name: /make admin/i })
    );
    await waitFor(() => {
      expect(within(memberRow).getByText("admin")).toBeInTheDocument();
    });

    // Delete sara_dev
    await userEvent.click(
      screen.getByRole("button", { name: "Delete user sara_dev" })
    );
    await waitFor(() => {
      expect(screen.queryByTestId("user-row-sara_dev")).not.toBeInTheDocument();
    });
  });
});
