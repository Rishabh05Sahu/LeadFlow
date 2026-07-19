import { expect, test, type Page } from "@playwright/test";

/**
 * Follow-up tasks.
 *
 * Tasks are owner-scoped like leads: a sales executive sees only their own.
 */

const PASSWORD = "leadflow123";

const USERS = {
  admin: "admin@skyline.test",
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

async function createTask(
  page: Page,
  title: string,
  options: { assignTo?: string } = {},
): Promise<void> {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Add task" }).click();
  await page.getByLabel("What needs doing").fill(title);

  if (options.assignTo !== undefined) {
    await page.getByRole("combobox", { name: "Assign to" }).click();
    await page
      .getByRole("option", { name: options.assignTo, exact: true })
      .click();
  }

  await page
    .getByRole("button", { name: "Add task", exact: true })
    .last()
    .click();
  await expect(page.getByText("Task added.")).toBeVisible({ timeout: 15_000 });
}

test.describe("tasks", () => {
  test("an admin can add a task and complete it", async ({ page }) => {
    const title = unique("Follow up");

    await signIn(page, USERS.admin);
    await createTask(page, title);

    await expect(page.getByText(title)).toBeVisible();

    await page.getByRole("checkbox", { name: `Complete ${title}` }).check();
    await expect(page.getByText("Task completed.")).toBeVisible({
      timeout: 15_000,
    });

    // Completing is reversible, so the reopen affordance replaces it.
    await expect(
      page.getByRole("checkbox", { name: `Reopen ${title}` }),
    ).toBeVisible();
  });

  test("requires a meaningful title", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "Add task" }).click();
    await page.getByLabel("What needs doing").fill("no");
    await page
      .getByRole("button", { name: "Add task", exact: true })
      .last()
      .click();

    await expect(page.getByText("Describe what needs doing.")).toBeVisible();
  });
});

test.describe("task visibility", () => {
  test("a sales executive does not see another agent's task", async ({
    page,
  }) => {
    const mine = unique("Mine");
    const theirs = unique("Theirs");

    await signIn(page, USERS.manager);
    await createTask(page, mine, { assignTo: "Anjali Nair" });
    await createTask(page, theirs); // stays with the manager

    await page.context().clearCookies();
    await signIn(page, USERS.sales);
    await page.goto("/tasks");

    await expect(page.getByText(mine)).toBeVisible();
    await expect(page.getByText(theirs)).toHaveCount(0);
  });
});

test.describe("task permissions", () => {
  test("a viewer cannot add tasks", async ({ page }) => {
    await signIn(page, USERS.viewer);
    await page.goto("/tasks");

    await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add task" })).toHaveCount(0);
  });

  test("a sales executive can add tasks but not delete them", async ({
    page,
  }) => {
    const title = unique("NoDelete");

    await signIn(page, USERS.sales);
    await createTask(page, title);

    await page.getByRole("button", { name: `Actions for ${title}` }).click();
    // task:update without task:delete.
    await expect(
      page.getByRole("menuitem", { name: "Cancel task" }),
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
  });
});
