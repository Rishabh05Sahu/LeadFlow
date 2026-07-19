import { expect, test, type Page } from "@playwright/test";

/**
 * In-app notifications.
 *
 * Notifications are personal, so the checks here are that they reach the right
 * person and only that person. Assertions are scoped to the dropdown itself —
 * the page behind it also contains task titles, and matching those would pass
 * for the wrong reason.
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

/** Opens the bell and returns the dropdown, so assertions stay scoped to it. */
async function openNotifications(page: Page) {
  await page.getByRole("button", { name: /Notifications/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  return menu;
}

async function addTask(
  page: Page,
  title: string,
  assignTo?: string,
): Promise<void> {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Add task" }).click();
  await page.getByLabel("What needs doing").fill(title);

  if (assignTo !== undefined) {
    await page.getByRole("combobox", { name: "Assign to" }).click();
    await page.getByRole("option", { name: assignTo, exact: true }).click();
  }

  await page
    .getByRole("button", { name: "Add task", exact: true })
    .last()
    .click();
  await expect(page.getByText("Task added.")).toBeVisible();
}

test.describe("notifications", () => {
  test("assigning a task notifies the assignee", async ({ page }) => {
    const title = unique("Notify");

    await signIn(page, USERS.manager);
    await addTask(page, title, "Anjali Nair");

    await page.context().clearCookies();
    await signIn(page, USERS.sales);

    const menu = await openNotifications(page);
    // Matched by the unique title, so it cannot pass on an older notification.
    await expect(menu.getByText(title)).toBeVisible();
  });

  test("the assigner is not notified of their own action", async ({ page }) => {
    const title = unique("NoSelfNotify");

    await signIn(page, USERS.manager);
    await addTask(page, title, "Anjali Nair");

    const menu = await openNotifications(page);
    await expect(menu.getByText(title)).toHaveCount(0);
  });

  test("a task you create for yourself notifies nobody", async ({ page }) => {
    const title = unique("SelfTask");

    await signIn(page, USERS.sales);
    await addTask(page, title);

    const menu = await openNotifications(page);
    await expect(menu.getByText(title)).toHaveCount(0);
  });

  test("marking all read clears the unread badge", async ({ page }) => {
    const title = unique("ReadBadge");

    // Guarantee an unread notification rather than relying on leftovers.
    await signIn(page, USERS.manager);
    await addTask(page, title, "Anjali Nair");

    await page.context().clearCookies();
    await signIn(page, USERS.sales);

    await openNotifications(page);
    await page.getByRole("button", { name: "Mark all read" }).click();

    // Close the menu before asserting: the trigger is what carries the unread
    // count, and reading it while the menu is open races the re-render.
    await page.keyboard.press("Escape");

    // The accessible name drops the count once nothing is unread.
    await expect(
      page.getByRole("button", { name: "Notifications", exact: true }),
    ).toBeVisible();
  });
});
