import { expect, test } from "@playwright/test";

/**
 * Critical-path coverage for the unauthenticated experience and the route
 * guard. Flows that require a signed-in user are added alongside the seeded
 * fixtures they depend on.
 */

test.describe("route protection", () => {
  test("redirects an anonymous visitor to sign-in", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page).toHaveURL(/\/sign-in/);
    await expect(
      page.getByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
  });

  test("preserves the requested page as a callback URL", async ({ page }) => {
    await page.goto("/settings");

    // So sign-in can return the user where they were headed.
    await expect(page).toHaveURL(/callbackUrl=%2Fsettings/);
  });
});

test.describe("sign-in form", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/sign-in");
  });

  test("validates the email format before submitting", async ({ page }) => {
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password").fill("something");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  });

  test("reports bad credentials without revealing which field was wrong", async ({
    page,
  }) => {
    await page.getByLabel("Email").fill("nobody@example.com");
    await page.getByLabel("Password").fill("wrongpassword1");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  });

  test("links to sign-up", async ({ page }) => {
    await page.getByRole("link", { name: "Create a workspace" }).click();
    await expect(page).toHaveURL(/\/sign-up/);
  });
});

test.describe("sign-up form", () => {
  test("requires the password confirmation to match", async ({ page }) => {
    await page.goto("/sign-up");

    await page.getByLabel("Company name").fill("Skyline Realty");
    await page.getByLabel("Your name").fill("Priya Sharma");
    await page.getByLabel("Work email").fill("priya@skyline.test");
    await page.getByLabel("Password", { exact: true }).fill("blueharbour7");
    await page.getByLabel("Confirm password").fill("different1");

    await page.getByRole("button", { name: "Create workspace" }).click();

    await expect(page.getByText("Passwords do not match.")).toBeVisible();
  });
});

test.describe("landing page", () => {
  test("presents the primary calls to action", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: /Never lose another property lead/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Create your workspace" }),
    ).toBeVisible();
  });
});
