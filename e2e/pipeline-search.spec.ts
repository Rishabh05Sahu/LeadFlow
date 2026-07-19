import { expect, test, type Page } from "@playwright/test";

/**
 * Pipeline board and global search.
 *
 * Dragging is not exercised here — it is an enhancement over the stage select
 * that already has coverage. What matters is that the board reflects the same
 * scoping as the list, and that search never returns what a caller cannot see.
 */

const PASSWORD = "leadflow123";

const USERS = {
  manager: "manager@skyline.test",
  sales: "sales@skyline.test",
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

async function addLead(
  page: Page,
  name: string,
  assignTo?: string,
): Promise<void> {
  await page.goto("/leads");
  await page.getByRole("button", { name: "Add lead" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Phone").fill("9876543210");

  if (assignTo !== undefined) {
    await page.getByRole("combobox", { name: "Assign to" }).click();
    await page.getByRole("option", { name: assignTo, exact: true }).click();
  }

  await page
    .getByRole("button", { name: "Add lead", exact: true })
    .last()
    .click();
  await expect(page.getByText("Lead added.")).toBeVisible();
}

test.describe("pipeline board", () => {
  test("shows every stage, including empty ones", async ({ page }) => {
    await signIn(page, USERS.manager);
    await page.goto("/pipeline");

    // A gap in the middle of a pipeline is information; hiding the column
    // would conceal it.
    for (const stage of [
      "New",
      "Qualified",
      "Site visit scheduled",
      "Negotiation",
      "Closed won",
      "Closed lost",
    ]) {
      await expect(page.getByRole("region", { name: stage })).toBeVisible();
    }
  });

  test("places a new lead in the New column", async ({ page }) => {
    const name = unique("Boarded");

    await signIn(page, USERS.manager);
    await addLead(page, name);

    await page.goto("/pipeline");
    await expect(
      page.getByRole("region", { name: "New" }).getByText(name),
    ).toBeVisible();
  });

  test("a sales executive's board shows only their own leads", async ({
    page,
  }) => {
    const mine = unique("BoardMine");
    const theirs = unique("BoardTheirs");

    await signIn(page, USERS.manager);
    await addLead(page, mine, "Anjali Nair");
    await addLead(page, theirs);

    await page.context().clearCookies();
    await signIn(page, USERS.sales);
    await page.goto("/pipeline");

    await expect(page.getByText(mine)).toBeVisible();
    await expect(page.getByText(theirs)).toHaveCount(0);
  });
});

test.describe("global search", () => {
  test("finds a lead by name", async ({ page }) => {
    const name = unique("Findable");

    await signIn(page, USERS.manager);
    await addLead(page, name);

    await page.getByRole("button", { name: "Search" }).click();
    await page.getByLabel("Search query").fill(name);

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(name)).toBeVisible();
  });

  test("opens the record it finds", async ({ page }) => {
    const name = unique("Navigable");

    await signIn(page, USERS.manager);
    await addLead(page, name);

    await page.getByRole("button", { name: "Search" }).click();
    await page.getByLabel("Search query").fill(name);
    // Click the result button itself, not the text node inside it.
    await page
      .getByRole("dialog")
      .getByRole("button", { name: new RegExp(name) })
      .click();

    await expect(page).toHaveURL(/\/leads\/[0-9a-f-]{36}/);
  });

  test("never returns a lead the caller cannot see", async ({ page }) => {
    const theirs = unique("SearchHidden");

    // Left with the manager, so the sales executive has no access to it.
    await signIn(page, USERS.manager);
    await addLead(page, theirs);

    await page.context().clearCookies();
    await signIn(page, USERS.sales);

    await page.getByRole("button", { name: "Search" }).click();
    await page.getByLabel("Search query").fill(theirs);

    const dialog = page.getByRole("dialog");
    // Search runs under the same scope as the list, so it cannot be used to
    // discover another agent's pipeline.
    await expect(dialog.getByText(/Nothing found/)).toBeVisible();
  });

  test("waits for a usable query before searching", async ({ page }) => {
    await signIn(page, USERS.manager);

    await page.getByRole("button", { name: "Search" }).click();
    await page.getByLabel("Search query").fill("a");

    await expect(
      page.getByRole("dialog").getByText(/Type at least 2 characters/),
    ).toBeVisible();
  });
});
