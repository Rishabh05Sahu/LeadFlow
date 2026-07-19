import { expect, test, type Page } from "@playwright/test";

/**
 * Call logging.
 *
 * The behaviour that matters: the outcome of a call decides what happens next.
 * An unanswered call must always leave a follow-up behind — that is the gap
 * this product exists to close.
 */

const PASSWORD = "leadflow123";

const USERS = {
  manager: "manager@skyline.test",
  sales: "sales@skyline.test",
  viewer: "viewer@skyline.test",
} as const;

function unique(label: string): string {
  return `E2E ${label} ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

/** Creates a lead and opens it, returning nothing but leaving us on its page. */
async function openNewLead(page: Page, name: string): Promise<void> {
  await page.goto("/leads");
  await page.getByRole("button", { name: "Add lead" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Phone").fill("9876543210");
  await page
    .getByRole("button", { name: "Add lead", exact: true })
    .last()
    .click();
  await expect(page.getByText("Lead added.")).toBeVisible();

  await page.getByRole("link", { name }).click();
  await expect(page).toHaveURL(/\/leads\/[0-9a-f-]{36}/);
}

test.describe("logging a call", () => {
  test("an unanswered call schedules a follow-up automatically", async ({
    page,
  }) => {
    const name = unique("NoAnswer");

    await signIn(page, USERS.manager);
    await openNewLead(page, name);

    await page.getByRole("button", { name: "Log call" }).click();
    await page.getByRole("button", { name: "No answer" }).click();

    // The follow-up is pre-selected for this outcome, not left to the agent.
    await expect(
      page.getByText(/Try calling again — no answer last time/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Save call" }).click();
    await expect(
      page.getByText("Call logged and follow-up scheduled."),
    ).toBeVisible();

    // The task exists, chasing this specific lead.
    await page.goto("/tasks");
    await expect(
      page.getByText("Try calling again — no answer last time").first(),
    ).toBeVisible();
  });

  test("records the call on the lead", async ({ page }) => {
    const name = unique("Connected");

    await signIn(page, USERS.manager);
    await openNewLead(page, name);

    await page.getByRole("button", { name: "Log call" }).click();
    await page.getByRole("button", { name: "Spoke with them" }).click();
    await page.getByLabel("How long (minutes)").fill("6");
    await page.getByLabel("Notes").fill("Wants a 3BHK in Whitefield.");
    await page.getByRole("button", { name: "Save call" }).click();

    await expect(page.getByText("Call logged.")).toBeVisible();

    // Shown in the call history, and on the lead's timeline.
    await expect(page.getByText("Wants a 3BHK in Whitefield.")).toBeVisible();
    await expect(
      page.getByText(/Outgoing call — spoke with the buyer/),
    ).toBeVisible();
  });

  test("a promised callback time requires a time", async ({ page }) => {
    const name = unique("Callback");

    await signIn(page, USERS.manager);
    await openNewLead(page, name);

    await page.getByRole("button", { name: "Log call" }).click();
    await page.getByRole("button", { name: "Asked to call back" }).click();
    await page.getByRole("button", { name: "Save call" }).click();

    // A callback with no time is not a commitment to anything.
    await expect(
      page.getByText("Say when they want to be called back."),
    ).toBeVisible();
  });

  test("does not chase someone who said no", async ({ page }) => {
    const name = unique("NotInterested");

    await signIn(page, USERS.manager);
    await openNewLead(page, name);

    await page.getByRole("button", { name: "Log call" }).click();
    await page.getByRole("button", { name: "Not interested" }).click();

    await expect(
      page.getByText("This outcome doesn't need chasing."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Save call" }).click();
    // No follow-up, so the plainer confirmation.
    await expect(page.getByText("Call logged.")).toBeVisible();
  });
});

test.describe("call log", () => {
  test("shows logged calls with their outcome", async ({ page }) => {
    const name = unique("Listed");

    await signIn(page, USERS.manager);
    await openNewLead(page, name);

    await page.getByRole("button", { name: "Log call" }).click();
    await page.getByRole("button", { name: "Left voicemail" }).click();
    await page.getByRole("button", { name: "Save call" }).click();
    await expect(page.getByText(/Call logged/)).toBeVisible();

    await page.goto("/calls");
    const row = page.locator("tbody tr").filter({ hasText: name });
    await expect(row.getByText("Left voicemail")).toBeVisible();
  });
});

test.describe("call permissions", () => {
  test("a viewer can see the log but cannot log a call", async ({ page }) => {
    await signIn(page, USERS.viewer);
    await page.goto("/calls");

    await expect(page.getByRole("heading", { name: "Calls" })).toBeVisible();

    await page.goto("/leads");
    const firstLead = page.locator("tbody tr a").first();

    if ((await firstLead.count()) > 0) {
      await firstLead.click();
      await expect(page.getByRole("button", { name: "Log call" })).toHaveCount(
        0,
      );
    }
  });

  test("a sales executive can log calls", async ({ page }) => {
    const name = unique("SalesCall");

    await signIn(page, USERS.sales);
    await openNewLead(page, name);

    await expect(page.getByRole("button", { name: "Log call" })).toBeVisible();
  });
});
