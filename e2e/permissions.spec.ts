import { expect, test, type Page } from "@playwright/test";

/**
 * Tenant and role boundary coverage against a real database.
 *
 * These exercise the claims that matter most: that a role sees only what its
 * permissions allow, and that hiding UI is not what enforces it. Each test that
 * asserts a denial also drives the underlying route directly, so a passing
 * result cannot come from a merely hidden button.
 *
 * Depends on `pnpm db:seed`.
 */

const PASSWORD = "leadflow123";

const USERS = {
  admin: "admin@skyline.test",
  manager: "manager@skyline.test",
  sales: "sales@skyline.test",
  viewer: "viewer@skyline.test",
} as const;

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Generous timeout: the first sign-in against a cold Neon endpoint pays for
  // connection establishment on top of a deliberately slow cost-12 bcrypt
  // comparison, which together exceed the 5s default.
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

test.describe("authenticated shell", () => {
  test("signs an admin in and shows their role", async ({ page }) => {
    await signIn(page, USERS.admin);

    await expect(page.getByText("Skyline Realty").first()).toBeVisible();
    await expect(page.getByText("Admin").first()).toBeVisible();
  });

  test("redirects a signed-in user away from sign-in", async ({ page }) => {
    await signIn(page, USERS.admin);

    await page.goto("/sign-in");
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("signs out and re-protects the dashboard", async ({ page }) => {
    await signIn(page, USERS.admin);

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /Sign out/ }).click();

    await expect(page).toHaveURL(/\/sign-in/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

test.describe("settings permissions", () => {
  test("an admin can edit organization settings", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/settings");

    await expect(page.getByLabel("Company name")).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toBeVisible();
  });

  test("a sales manager gets read-only settings, not a save button", async ({
    page,
  }) => {
    // SALES_MANAGER is the role that holds settings:read *without*
    // settings:update, so it is the only one that reaches the read-only view.
    await signIn(page, USERS.manager);
    await page.goto("/settings");

    await expect(page.getByText(/read-only access/i)).toBeVisible();
    await expect(page.getByLabel("Company name")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Save changes" }),
    ).toHaveCount(0);
  });

  for (const role of ["sales", "viewer"] as const) {
    test(`a ${role} user cannot reach settings at all`, async ({ page }) => {
      await signIn(page, USERS[role]);
      // Navigated directly: the nav item is hidden, but the route itself is
      // what must enforce this.
      await page.goto("/settings");

      // Neither role holds settings:read, so the route rejects the request
      // rather than rendering a restricted view...
      await expect(page.getByLabel("Company name")).toHaveCount(0);

      // ...and the rejection is presented as a real page, not a raw error.
      await expect(
        page.getByRole("heading", { name: /isn't available/i }),
      ).toBeVisible();
    });
  }
});

test.describe("navigation reflects permissions", () => {
  test("an admin sees Settings in the sidebar", async ({ page }) => {
    await signIn(page, USERS.admin);

    await expect(
      page.getByRole("navigation", { name: "Primary" }).getByText("Settings"),
    ).toBeVisible();
  });

  test("a sales executive does not", async ({ page }) => {
    await signIn(page, USERS.sales);

    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav.getByText("Settings")).toHaveCount(0);
    // Team remains visible: user:read is granted to every role.
    await expect(nav.getByText("Team")).toBeVisible();
  });
});

test.describe("team visibility", () => {
  test("a manager sees every seeded member of their organization", async ({
    page,
  }) => {
    await signIn(page, USERS.manager);
    await page.goto("/team");

    for (const email of Object.values(USERS)) {
      await expect(page.getByText(email)).toBeVisible();
    }
  });

  test("members of other organizations are never listed", async ({ page }) => {
    await signIn(page, USERS.manager);
    await page.goto("/team");

    // Own tenant is visible...
    await expect(page.getByText(USERS.admin)).toBeVisible();

    // ...and the separately seeded tenant is not, at all. A row count would
    // not prove this: it passes trivially whenever the totals happen to agree.
    for (const outsider of ["admin@meridian.test", "sales@meridian.test"]) {
      await expect(page.getByText(outsider)).toHaveCount(0);
    }

    // No row belongs to the other organization.
    const rows = page.locator("tbody tr");
    await expect(rows.filter({ hasText: "@meridian.test" })).toHaveCount(0);
    expect(await rows.count()).toBeGreaterThan(0);
  });
});
