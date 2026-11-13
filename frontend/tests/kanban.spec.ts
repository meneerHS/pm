import { expect, test, type Page } from "@playwright/test";
import { initialData } from "../src/lib/kanban";

const loginAndResetBoard = async (page: Page) => {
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

  const putRes = await page.request.put("/api/board", { data: initialData });
  expect(putRes.ok()).toBeTruthy();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
};

test("requires sign in, persists session on reload, and logs out", async ({ page }) => {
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

test("adds a card to a column and persists across reload", async ({ page }) => {
  await loginAndResetBoard(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  const putPromise = page.waitForResponse(
    (res) => res.url().endsWith("/api/board") && res.request().method() === "PUT"
  );
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await putPromise;
  await expect(firstColumn.getByText("Playwright card")).toBeVisible();

  await page.reload();
  await expect(
    page.locator('[data-testid^="column-"]').first().getByText("Playwright card")
  ).toBeVisible();
});

test("edits an existing card and persists across reload", async ({ page }) => {
  await loginAndResetBoard(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn
    .getByRole("button", { name: "Edit Align roadmap themes", exact: true })
    .click();
  await firstColumn.getByLabel("Edit card title").fill("Edited via Playwright");
  await firstColumn.getByLabel("Edit card details").fill("Updated details via e2e.");
  const putPromise = page.waitForResponse(
    (res) => res.url().endsWith("/api/board") && res.request().method() === "PUT"
  );
  await firstColumn.getByRole("button", { name: /save/i }).click();
  await putPromise;
  await expect(firstColumn.getByText("Edited via Playwright")).toBeVisible();

  await page.reload();
  await expect(
    page.locator('[data-testid^="column-"]').first().getByText("Edited via Playwright")
  ).toBeVisible();
});

test("moves a card between columns and persists across logout and login", async ({ page }) => {
  await loginAndResetBoard(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  const putPromise = page.waitForResponse(
    (res) => res.url().endsWith("/api/board") && res.request().method() === "PUT"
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

  // Log out and log back in to verify the moved card is remembered
  await page.getByRole("button", { name: /log out/i }).click();
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(
    page.getByRole("heading", { name: "Kanban Studio", exact: true })
  ).toBeVisible();
  await expect(page.getByTestId("column-col-review").getByTestId("card-card-1")).toBeVisible();

  // Reset board back to clean initialData after test
  await page.request.put("/api/board", { data: initialData });
});

test("uses AI chat sidebar to create and move a card live on the board", async ({ page }) => {
  await loginAndResetBoard(page);

  if (!process.env.RUN_LIVE_AI_E2E) {
    const updatedBoard = JSON.parse(JSON.stringify(initialData));
    updatedBoard.cards["card-e2e"] = {
      id: "card-e2e",
      title: "AI E2E Card",
      details: "Created from E2E",
    };
    updatedBoard.columns[0].cardIds = updatedBoard.columns[0].cardIds.filter(
      (id: string) => id !== "card-1"
    );
    updatedBoard.columns[3].cardIds.push("card-1");
    updatedBoard.columns[4].cardIds.push("card-e2e");

    await page.route("**/api/chat", async (route) => {
      await page.request.put("/api/board", { data: updatedBoard });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Created 'AI E2E Card' in Done and moved 'Align roadmap themes' to Review.",
          board: updatedBoard,
        }),
      });
    });
  }

  const sidebar = page.getByTestId("chat-sidebar");
  await expect(sidebar).toBeVisible();

  const chatInput = sidebar.getByLabel("Ask AI assistant");
  await chatInput.fill(
    "Create a card titled 'AI E2E Card' with details 'Created from E2E' in the 'Done' column, and move 'Align roadmap themes' to the 'Review' column."
  );

  const chatResponsePromise = page.waitForResponse(
    (res) => res.url().endsWith("/api/chat") && res.request().method() === "POST"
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

  // Verify persistence across page reload
  await page.reload();
  await expect(
    page.getByTestId("column-col-done").getByText("AI E2E Card")
  ).toBeVisible();

  // Reset board back to clean initialData after test
  await page.request.put("/api/board", { data: initialData });
});
