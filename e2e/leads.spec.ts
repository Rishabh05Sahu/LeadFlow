import { expect, test, type Page } from "@playwright/test";

/**
 * Lead management, and above all lead *visibility*.
 *
 * The central claim under test: a sales executive sees only the leads assigned
 * to them, and cannot reach another agent's lead even by navigating straight
 * to its URL. Hiding a row is not what enforces that.
 */

const PASSWORD = "leadflow123";

const USERS = {
  admin: "admin@skyline.test",
  manager: "manager@skyline.test",
  sales: "sales@skyline.test",
  viewer: "viewer@skyline.test",
} as const;

function uniqueName(label: string): string {
  return `E2E ${label} ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

/** Creates a lead and returns its detail-page URL. */
async function createLead(
  page: Page,
  name: string,
  options: { assignTo?: string } = {},
): Promise<string> {
  await page.goto("/leads");
  await page.getByRole("button", { name: "Add lead" }).click();

  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Phone").fill("9876543210");
  await page.getByLabel("Budget from").fill("8000000");
  await page.getByLabel("Budget to").fill("12000000");

  if (options.assignTo !== undefined) {
    await page.getByRole("combobox", { name: "Assign to" }).click();
    await page
      .getByRole("option", { name: options.assignTo, exact: true })
      .click();
  }

  await page
    .getByRole("button", { name: "Add lead", exact: true })
    .last()
    .click();
  await expect(page.getByText("Lead added.")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("link", { name }).click();
  await expect(page).toHaveURL(/\/leads\/[0-9a-f-]{36}/, { timeout: 15_000 });
  return page.url();
}

test.describe("lead creation", () => {
  test("an admin can add a lead and see it in the list", async ({ page }) => {
    const name = uniqueName("Create");

    await signIn(page, USERS.admin);
    await createLead(page, name);

    // Budget renders in Indian units, not raw rupees.
    await expect(page.getByText("₹80 L – ₹1.2 Cr")).toBeVisible();

    await page.goto("/leads");
    await expect(page.getByRole("link", { name })).toBeVisible();
  });

  test("records creation in the lead's history", async ({ page }) => {
    const name = uniqueName("History");

    await signIn(page, USERS.admin);
    await createLead(page, name);

    await expect(page.getByText(/Lead created from/)).toBeVisible();
  });

  test("rejects an inverted budget range", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/leads");
    await page.getByRole("button", { name: "Add lead" }).click();

    await page.getByLabel("Name").fill(uniqueName("Invalid"));
    await page.getByLabel("Phone").fill("9876543210");
    await page.getByLabel("Budget from").fill("12000000");
    await page.getByLabel("Budget to").fill("8000000");

    await page
      .getByRole("button", { name: "Add lead", exact: true })
      .last()
      .click();

    await expect(
      page.getByText("Minimum budget cannot exceed the maximum."),
    ).toBeVisible();
  });

  test("requires a plausible phone number", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/leads");
    await page.getByRole("button", { name: "Add lead" }).click();

    await page.getByLabel("Name").fill(uniqueName("NoPhone"));
    await page.getByLabel("Phone").fill("123");

    await page
      .getByRole("button", { name: "Add lead", exact: true })
      .last()
      .click();

    await expect(page.getByText("Enter a valid phone number.")).toBeVisible();
  });
});

test.describe("lead visibility", () => {
  test("a sales executive does not see another agent's lead", async ({
    page,
  }) => {
    const mine = uniqueName("Assigned");
    const theirs = uniqueName("Unassigned");

    // The manager creates one lead for the executive and keeps one unassigned.
    await signIn(page, USERS.manager);
    await createLead(page, mine, { assignTo: "Anjali Nair" });
    const theirUrl = await createLead(page, theirs);

    await page.context().clearCookies();
    await signIn(page, USERS.sales);
    await page.goto("/leads");

    await expect(page.getByRole("link", { name: mine })).toBeVisible();
    await expect(page.getByRole("link", { name: theirs })).toHaveCount(0);

    // ...and the URL is not a way around it. Scoping happens in the query, so
    // the lead is indistinguishable from one that does not exist.
    await page.goto(theirUrl);
    await expect(page.getByRole("heading", { name: theirs })).toHaveCount(0);
  });

  test("a manager sees leads regardless of who owns them", async ({ page }) => {
    const name = uniqueName("ManagerView");

    await signIn(page, USERS.manager);
    await createLead(page, name, { assignTo: "Anjali Nair" });

    await page.goto("/leads");
    await expect(page.getByRole("link", { name })).toBeVisible();
    // The owner column only exists for roles that can see everyone's leads.
    await expect(
      page.getByRole("columnheader", { name: "Owner" }),
    ).toBeVisible();
  });

  test("a sales executive gets no owner column, since all leads are theirs", async ({
    page,
  }) => {
    await signIn(page, USERS.sales);
    await page.goto("/leads");

    await expect(page.getByRole("columnheader", { name: "Owner" })).toHaveCount(
      0,
    );
  });
});

test.describe("lead permissions", () => {
  test("a viewer cannot add leads", async ({ page }) => {
    await signIn(page, USERS.viewer);
    await page.goto("/leads");

    await expect(page.getByRole("button", { name: "Add lead" })).toHaveCount(0);
  });

  test("a sales executive cannot assign leads to others", async ({ page }) => {
    await signIn(page, USERS.sales);
    await page.goto("/leads");
    await page.getByRole("button", { name: "Add lead" }).click();

    // No `lead:assign`, so the control is absent — and the action re-checks.
    await expect(page.getByRole("combobox", { name: "Assign to" })).toHaveCount(
      0,
    );
  });
});

test.describe("pipeline", () => {
  test("moving a lead records the change in its history", async ({ page }) => {
    const name = uniqueName("Stage");

    await signIn(page, USERS.admin);
    await createLead(page, name);

    await page.getByRole("combobox", { name: "Pipeline stage" }).click();
    await page.getByRole("option", { name: "Qualified", exact: true }).click();

    await expect(page.getByText("Moved to Qualified.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Moved from New to Qualified")).toBeVisible();
  });

  test("closing a lead as lost requires a reason", async ({ page }) => {
    const name = uniqueName("Lost");

    await signIn(page, USERS.admin);
    await createLead(page, name);

    await page.getByRole("combobox", { name: "Pipeline stage" }).click();
    await page
      .getByRole("option", { name: "Closed lost", exact: true })
      .click();

    // The prompt exists so lost-reason analytics are possible at all.
    await expect(
      page.getByRole("heading", { name: "Why was this lead lost?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Mark as lost" }),
    ).toBeDisabled();

    await page.getByLabel("Reason").fill("Bought from another consultancy");
    await page.getByRole("button", { name: "Mark as lost" }).click();

    await expect(page.getByText("Moved to Closed lost.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText("Bought from another consultancy"),
    ).toBeVisible();
  });
});
