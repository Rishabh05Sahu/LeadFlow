import { expect, test, type Page } from "@playwright/test";

/**
 * Invitation lifecycle against a real database.
 *
 * Each run invites a unique address so repeated runs do not collide with
 * accounts left behind by earlier ones.
 */

const PASSWORD = "leadflow123";
const NEW_PASSWORD = "harbourlight9";

const USERS = {
  admin: "admin@skyline.test",
  manager: "manager@skyline.test",
  sales: "sales@skyline.test",
} as const;

function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@skyline.test`;
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

/** Invites `email` and returns the acceptance link shown to the admin. */
async function createInvite(
  page: Page,
  email: string,
  roleLabel: string,
): Promise<string> {
  await page.goto("/team");
  await page.getByRole("button", { name: "Invite member" }).click();

  await page.getByLabel("Email").fill(email);
  await page.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: roleLabel, exact: true }).click();
  await page.getByRole("button", { name: "Create invite" }).click();

  await expect(page.getByText("Invite ready")).toBeVisible({
    timeout: 15_000,
  });

  const link = await page.getByRole("textbox").last().inputValue();
  expect(link).toContain("/invite/");
  return link;
}

test.describe("invitation lifecycle", () => {
  test("an invited person can accept and then sign in", async ({ page }) => {
    const email = uniqueEmail("accept");

    await signIn(page, USERS.admin);
    const link = await createInvite(page, email, "Sales Executive");

    // Accept as the invitee would, from a clean session.
    await page.context().clearCookies();
    await page.goto(link);

    await expect(
      page.getByRole("heading", { name: /Join Skyline Realty/i }),
    ).toBeVisible();
    // The address is fixed by the invitation, not chosen by the invitee.
    await expect(page.getByLabel("Email")).toBeDisabled();

    await page.getByLabel("Your name").fill("E2E Invitee");
    await page.getByLabel("Choose a password").fill(NEW_PASSWORD);
    await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Join the team" }).click();

    await expect(page).toHaveURL(/\/sign-in/, { timeout: 30_000 });

    // The account is real: it authenticates and lands in the workspace.
    await signIn(page, email, NEW_PASSWORD);
    await expect(page.getByText("Skyline Realty").first()).toBeVisible();
  });

  test("an invitation link cannot be used twice", async ({ page }) => {
    const email = uniqueEmail("reuse");

    await signIn(page, USERS.admin);
    const link = await createInvite(page, email, "Viewer");

    await page.context().clearCookies();
    await page.goto(link);
    await page.getByLabel("Your name").fill("First Use");
    await page.getByLabel("Choose a password").fill(NEW_PASSWORD);
    await page.getByLabel("Confirm password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Join the team" }).click();
    await expect(page).toHaveURL(/\/sign-in/, { timeout: 30_000 });

    // The token is spent on acceptance, so the same link cannot enrol again.
    await page.goto(link);
    await expect(
      page.getByRole("heading", { name: /isn't valid/i }),
    ).toBeVisible();
  });

  test("a revoked invitation stops working", async ({ page }) => {
    const email = uniqueEmail("revoke");

    await signIn(page, USERS.admin);
    const link = await createInvite(page, email, "Viewer");

    await page.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: `Actions for ${email}` }).click();
    await page.getByRole("menuitem", { name: "Revoke invitation" }).click();
    await expect(page.getByText("Invitation revoked.")).toBeVisible({
      timeout: 15_000,
    });

    await page.context().clearCookies();
    await page.goto(link);
    await expect(
      page.getByRole("heading", { name: /isn't valid/i }),
    ).toBeVisible();
  });

  test("a garbage token shows the same message as an expired one", async ({
    page,
  }) => {
    // Invalid, expired, revoked and spent tokens are indistinguishable, so the
    // page cannot be used to probe which addresses were invited.
    await page.goto("/invite/not-a-real-token-at-all");
    await expect(
      page.getByRole("heading", { name: /isn't valid/i }),
    ).toBeVisible();
  });
});

test.describe("invitation permissions", () => {
  test("a sales executive cannot invite anyone", async ({ page }) => {
    await signIn(page, USERS.sales);
    await page.goto("/team");

    await expect(
      page.getByRole("button", { name: "Invite member" }),
    ).toHaveCount(0);
  });

  test("a sales manager is not offered the Admin role", async ({ page }) => {
    // The rank rule: a manager may invite, but never above their own level.
    await signIn(page, USERS.manager);
    await page.goto("/team");

    await page.getByRole("button", { name: "Invite member" }).click();
    await page.getByRole("combobox", { name: "Role" }).click();

    await expect(
      page.getByRole("option", { name: "Sales Executive", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: "Admin", exact: true }),
    ).toHaveCount(0);
  });

  test("an admin cannot act on their own row", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/team");

    const selfRow = page.locator("tbody tr").filter({ hasText: USERS.admin });
    await expect(selfRow.getByText("You")).toBeVisible();
    // No self-demotion and no self-removal.
    await expect(
      selfRow.getByRole("button", { name: /^Actions for/ }),
    ).toHaveCount(0);
  });
});
