import { expect, test, type Page } from "@playwright/test";
import { initialData } from "../src/lib/kanban";

const loginAsAdmin = async (page: Page) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /sign in to kanban studio/i })
  ).toBeVisible();
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
};

const loginAndResetPrimaryBoard = async (page: Page): Promise<number> => {
  await loginAsAdmin(page);

  // Remove any extra boards left by other tests and reset primary board
  const boardsRes = await page.request.get("/api/boards");
  expect(boardsRes.ok()).toBeTruthy();
  const boards: Array<{ id: number; name: string }> = await boardsRes.json();

  let primaryId: number;
  if (boards.length === 0) {
    const createRes = await page.request.post("/api/boards", {
      data: { name: "Product Roadmap", description: "Core roadmap", template: "starter" },
    });
    expect(createRes.ok()).toBeTruthy();
    primaryId = (await createRes.json()).id;
  } else {
    primaryId = boards[0].id;
    for (const extra of boards.slice(1)) {
      await page.request.delete(`/api/boards/${extra.id}`);
    }
    await page.request.patch(`/api/boards/${primaryId}`, {
      data: {
        name: "Product Roadmap",
        description: "Core roadmap tasks across discovery, delivery, and review.",
      },
    });
    const putRes = await page.request.put(`/api/boards/${primaryId}`, {
      data: initialData,
    });
    expect(putRes.ok()).toBeTruthy();
    await page.request.delete(`/api/boards/${primaryId}/chat`);
  }

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
  return primaryId;
};

test("requires sign in, persists session on reload, and logs out", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /sign in to kanban studio/i })
  ).toBeVisible();

  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByText("Invalid username or password")).toBeVisible();

  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();

  await page.getByRole("button", { name: /log out/i }).click();
  await expect(
    page.getByRole("heading", { name: /sign in to kanban studio/i })
  ).toBeVisible();
});

test("supports self-service registration, profile update, and account deletion", async ({
  page,
}) => {
  const uniqueUser = `e2e_user_${Date.now().toString().slice(-6)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: /create account/i }).click();

  await page.getByLabel("Username").fill(uniqueUser);
  await page.getByLabel("Display name").fill("E2E Member");
  await page.getByLabel("Email (optional)").fill(`${uniqueUser}@example.com`);
  await page.getByLabel("Password").fill("e2epassword123");
  await page.getByRole("button", { name: /create account/i }).click();

  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
  await expect(page.getByText("E2E Member")).toBeVisible();

  // Open Account modal, update display name, then delete the test account
  await page.getByRole("button", { name: "Account", exact: true }).click();
  const modal = page.getByRole("dialog", {
    name: /account and user management/i,
  });
  await expect(modal).toBeVisible();
  await expect(
    modal.getByRole("button", { name: /manage users/i })
  ).toHaveCount(0);

  await modal.getByLabel("Display name").fill("E2E Member Renamed");
  await modal.getByRole("button", { name: /save profile/i }).click();
  await expect(modal.getByText("Profile updated.")).toBeVisible();

  await modal
    .getByLabel(/confirm password to delete account/i)
    .fill("e2epassword123");
  await modal.getByRole("button", { name: /delete my account/i }).click();

  await expect(
    page.getByRole("heading", { name: /sign in to kanban studio/i })
  ).toBeVisible();
});

test("manages multiple boards per user with persistence across reload", async ({
  page,
}) => {
  await loginAndResetPrimaryBoard(page);

  // Create a new blank board
  await page.getByRole("button", { name: /\+ new board/i }).click();
  const dialog = page.getByRole("dialog", { name: /create board/i });
  await dialog.getByLabel(/board name/i).fill("Q2 Launch");
  await dialog.getByLabel(/description/i).fill("Launch readiness tasks");
  await dialog.getByRole("button", { name: /create board/i }).click();

  await expect(
    page.getByRole("tab", { name: /q2 launch/i })
  ).toHaveAttribute("aria-selected", "true");

  // Add a card on Q2 Launch
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Launch Checklist");
  await firstColumn.getByPlaceholder("Details").fill("Verify staging deploy");
  await firstColumn.getByLabel("New card priority").selectOption("urgent");
  await firstColumn.getByLabel("New card assignee").fill("Jordan");
  const putPromise = page.waitForResponse(
    (res) =>
      /\/api\/boards\/\d+$/.test(res.url()) && res.request().method() === "PUT"
  );
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await putPromise;
  await expect(firstColumn.getByText("Launch Checklist")).toBeVisible();

  // Switch back to Product Roadmap and confirm isolation
  await page.getByRole("tab", { name: /product roadmap/i }).click();
  await expect(page.getByTestId("card-card-1")).toBeVisible();
  await expect(page.getByText("Launch Checklist")).toHaveCount(0);

  // Reload and confirm both boards persisted
  await page.reload();
  await page.getByRole("tab", { name: /q2 launch/i }).click();
  await expect(page.getByText("Launch Checklist")).toBeVisible();

  // Delete Q2 Launch via Board settings
  await page.getByRole("button", { name: /board settings/i }).click();
  const settingsDialog = page.getByRole("dialog", { name: /board settings/i });
  await settingsDialog.getByRole("button", { name: /delete board/i }).click();
  await settingsDialog.getByRole("button", { name: /confirm delete/i }).click();
  await expect(page.getByRole("tab", { name: /q2 launch/i })).toHaveCount(0);
});

test("edits rich card metadata and filters the board", async ({ page }) => {
  await loginAndResetPrimaryBoard(page);

  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn
    .getByRole("button", { name: "Edit Align roadmap themes", exact: true })
    .click();

  const dialog = page.getByRole("dialog", { name: /edit card details/i });
  await dialog.getByLabel("Edit card title").fill("Edited via Playwright");
  await dialog.getByLabel("Edit card details").fill("Updated details via e2e.");
  await dialog.getByLabel("Priority").selectOption("urgent");
  await dialog.getByLabel("Due date").fill("2025-01-15");
  await dialog.getByLabel("Assignee").fill("Taylor");
  await dialog.getByLabel("New subtask").fill("Confirm release signoff");
  await dialog.getByRole("button", { name: /^add$/i }).click();

  const putPromise = page.waitForResponse(
    (res) =>
      /\/api\/boards\/\d+$/.test(res.url()) && res.request().method() === "PUT"
  );
  await dialog.getByRole("button", { name: /^save$/i }).click();
  await putPromise;

  await expect(firstColumn.getByText("Edited via Playwright")).toBeVisible();
  await expect(firstColumn.getByText("Overdue 2025-01-15")).toBeVisible();
  await expect(firstColumn.getByText("1/3 tasks")).toBeVisible();

  // Filter by overdue only
  await page.getByLabel(/overdue only/i).check();
  await expect(page.getByText("Edited via Playwright")).toBeVisible();
  await expect(page.getByText("Gather customer signals")).toHaveCount(0);
  await page.getByRole("button", { name: /clear filters/i }).click();

  // Reload and verify persistence
  await page.reload();
  await expect(
    page
      .locator('[data-testid^="column-"]')
      .first()
      .getByText("Edited via Playwright")
  ).toBeVisible();
});

test("moves a card between columns and persists across logout and login", async ({
  page,
}) => {
  await loginAndResetPrimaryBoard(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  const putPromise = page.waitForResponse(
    (res) =>
      /\/api\/boards\/\d+$/.test(res.url()) && res.request().method() === "PUT"
  );
  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await putPromise;
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();

  await page.getByRole("button", { name: /log out/i }).click();
  await loginAsAdmin(page);
  await expect(
    page.getByTestId("column-col-review").getByTestId("card-card-1")
  ).toBeVisible();
});

test("allows admin to create and delete workspace users", async ({ page }) => {
  await loginAndResetPrimaryBoard(page);
  const managedUser = `team_${Date.now().toString().slice(-6)}`;

  await page.getByRole("button", { name: /account & users/i }).click();
  const modal = page.getByRole("dialog", {
    name: /account and user management/i,
  });
  await modal.getByRole("button", { name: /manage users/i }).click();

  await modal.getByLabel("New user username").fill(managedUser);
  await modal.getByLabel("New user password").fill("teampass123");
  await modal.getByLabel("New user display name").fill("Team Member");
  await modal.getByRole("button", { name: /create user/i }).click();

  await expect(modal.getByTestId(`user-row-${managedUser}`)).toBeVisible();

  await modal
    .getByRole("button", { name: `Delete user ${managedUser}` })
    .click();
  await expect(modal.getByTestId(`user-row-${managedUser}`)).toHaveCount(0);
});

test("uses per-board AI chat sidebar to update the board live", async ({
  page,
}) => {
  const boardId = await loginAndResetPrimaryBoard(page);

  if (!process.env.RUN_LIVE_AI_E2E) {
    const updatedBoard = JSON.parse(JSON.stringify(initialData));
    updatedBoard.cards["card-e2e"] = {
      id: "card-e2e",
      title: "AI E2E Card",
      details: "Created from E2E",
      priority: "high",
      dueDate: null,
      tags: ["ai"],
      assignee: "",
      checklist: [],
    };
    updatedBoard.columns[0].cardIds = updatedBoard.columns[0].cardIds.filter(
      (id: string) => id !== "card-1"
    );
    updatedBoard.columns[3].cardIds.push("card-1");
    updatedBoard.columns[4].cardIds.push("card-e2e");

    await page.route(`**/api/boards/${boardId}/chat`, async (route) => {
      if (route.request().method() === "POST") {
        await page.request.put(`/api/boards/${boardId}`, {
          data: updatedBoard,
        });
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            message:
              "Created 'AI E2E Card' in Done and moved 'Align roadmap themes' to Review.",
            board: updatedBoard,
          }),
        });
        return;
      }
      await route.continue();
    });
  }

  const sidebar = page.getByTestId("chat-sidebar");
  await expect(sidebar).toBeVisible();

  const chatInput = sidebar.getByLabel("Ask AI assistant");
  await chatInput.fill(
    "Create a card titled 'AI E2E Card' in Done and move 'Align roadmap themes' to Review."
  );

  const chatResponsePromise = page.waitForResponse(
    (res) =>
      res.url().endsWith(`/api/boards/${boardId}/chat`) &&
      res.request().method() === "POST"
  );
  await sidebar.getByRole("button", { name: /send/i }).click();

  const chatRes = await chatResponsePromise;
  expect(chatRes.ok()).toBeTruthy();

  await expect(sidebar.getByTestId("chat-message-assistant")).toBeVisible();
  await expect(
    page.getByTestId("column-col-done").getByText("AI E2E Card")
  ).toBeVisible();
  await expect(
    page.getByTestId("column-col-review").getByText("Align roadmap themes")
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByTestId("column-col-done").getByText("AI E2E Card")
  ).toBeVisible();
});
