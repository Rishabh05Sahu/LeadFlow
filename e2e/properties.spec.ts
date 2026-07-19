import { expect, test, type Page } from "@playwright/test";

/**
 * Inventory management.
 *
 * Unlike leads, properties have no owner — inventory is organization-wide, so
 * the checks here are about tenant scoping and write permissions rather than
 * per-agent visibility.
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

async function createProperty(
  page: Page,
  title: string,
  options: { price?: string; project?: string } = {},
): Promise<void> {
  await page.goto("/properties");
  await page.getByRole("button", { name: "Add property" }).click();

  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Price").fill(options.price ?? "12000000");
  await page.getByLabel("Area").fill("1450");
  await page.getByLabel("Locality").fill("Whitefield");
  await page.getByLabel("City").fill("Bengaluru");

  if (options.project !== undefined) {
    await page.getByRole("combobox", { name: "Project" }).click();
    await page
      .getByRole("option", { name: options.project, exact: true })
      .click();
  }

  await page
    .getByRole("button", { name: "Add property", exact: true })
    .last()
    .click();

  await expect(page.getByText("Property added.")).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("inventory", () => {
  test("an admin can add a property and see it listed", async ({ page }) => {
    const title = unique("Villa");

    await signIn(page, USERS.admin);
    await createProperty(page, title);

    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    // Price renders in Indian units.
    await expect(page.getByText("₹1.2 Cr").first()).toBeVisible();
  });

  test("opens the detail page with the full record", async ({ page }) => {
    const title = unique("Detail");

    await signIn(page, USERS.admin);
    await createProperty(page, title);

    await page.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(/\/properties\/[0-9a-f-]{36}/, {
      timeout: 15_000,
    });

    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("1,450 sq ft")).toBeVisible();
    await expect(page.getByText("Available").first()).toBeVisible();
  });

  test("filters by search term", async ({ page }) => {
    const title = unique("Searchable");

    await signIn(page, USERS.admin);
    await createProperty(page, title);

    await page.goto("/properties");
    await page.getByLabel("Search properties").fill(title);

    await expect(page.getByRole("heading", { name: title })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("rejects a media link that is not an absolute URL", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/properties");
    await page.getByRole("button", { name: "Add property" }).click();

    await page.getByLabel("Title").fill(unique("BadMedia"));
    await page.getByRole("button", { name: "Add link" }).click();
    await page.getByLabel("Media link").fill("not-a-url");

    await page
      .getByRole("button", { name: "Add property", exact: true })
      .last()
      .click();

    await expect(
      page.getByText("Enter a valid URL, including https://"),
    ).toBeVisible();
  });
});

test.describe("projects", () => {
  test("an admin can add a project and attach a property to it", async ({
    page,
  }) => {
    const projectName = unique("Project");
    const propertyTitle = unique("Unit");

    await signIn(page, USERS.admin);

    await page.goto("/projects");
    await page.getByRole("button", { name: "Add project" }).click();
    await page.getByLabel("Name").fill(projectName);
    await page
      .getByRole("button", { name: "Add project", exact: true })
      .last()
      .click();
    await expect(page.getByText("Project added.")).toBeVisible({
      timeout: 15_000,
    });

    await createProperty(page, propertyTitle, { project: projectName });

    // The project's unit count reflects the attachment.
    await page.goto("/projects");
    const row = page.locator("tbody tr").filter({ hasText: projectName });
    await expect(row.getByRole("link", { name: "1" })).toBeVisible();
  });

  test("rejects a duplicate project name", async ({ page }) => {
    const projectName = unique("Duplicate");

    await signIn(page, USERS.admin);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await page.goto("/projects");
      await page.getByRole("button", { name: "Add project" }).click();
      await page.getByLabel("Name").fill(projectName);
      await page
        .getByRole("button", { name: "Add project", exact: true })
        .last()
        .click();

      if (attempt === 0) {
        await expect(page.getByText("Project added.")).toBeVisible({
          timeout: 15_000,
        });
      }
    }

    await expect(
      page.getByText("A project with that name already exists."),
    ).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("inventory permissions", () => {
  test("a viewer can browse but not add", async ({ page }) => {
    await signIn(page, USERS.viewer);
    await page.goto("/properties");

    // `property:read` without `property:create`.
    await expect(
      page.getByRole("heading", { name: "Properties" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add property" }),
    ).toHaveCount(0);
  });

  test("a sales executive can browse but not add", async ({ page }) => {
    await signIn(page, USERS.sales);
    await page.goto("/properties");

    await expect(
      page.getByRole("heading", { name: "Properties" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add property" }),
    ).toHaveCount(0);
  });

  test("a manager can add inventory", async ({ page }) => {
    await signIn(page, USERS.manager);
    await page.goto("/properties");

    await expect(
      page.getByRole("button", { name: "Add property" }),
    ).toBeVisible();
  });

  test("everyone with lead access sees Properties in the nav", async ({
    page,
  }) => {
    await signIn(page, USERS.sales);

    await expect(
      page.getByRole("navigation", { name: "Primary" }).getByText("Properties"),
    ).toBeVisible();
  });
});
