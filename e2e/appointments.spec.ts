import { expect, test, type Page } from "@playwright/test";

/**
 * Appointments.
 *
 * The behaviour worth guarding: an agent cannot be double-booked, and
 * completing a site visit advances the linked lead's stage.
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

/**
 * A `datetime-local` value far in the future, on a day unique to this run.
 *
 * Bookings persist between runs, so a fixed day would eventually collide with
 * an earlier run's appointment and trip the double-booking guard.
 */
// Inside the schedule's default 30-day window, but on a day unique to this
// run so repeated runs cannot collide with their own earlier bookings.
const RUN_DAY_OFFSET = 2 + Math.floor(Math.random() * 25);

function slot(hourOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + RUN_DAY_OFFSET);
  date.setHours(9 + hourOffset, 0, 0, 0);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

async function signIn(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

async function book(
  page: Page,
  title: string,
  options: { start?: string; end?: string; lead?: string } = {},
): Promise<void> {
  await page.goto("/appointments");
  await page.getByRole("button", { name: "Book appointment" }).click();

  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Starts").fill(options.start ?? slot(0));
  await page.getByLabel("Ends").fill(options.end ?? slot(1));

  if (options.lead !== undefined) {
    await page.getByRole("combobox", { name: "Lead" }).click();
    await page.getByRole("option", { name: options.lead, exact: true }).click();
  }

  await page.getByRole("button", { name: "Book", exact: true }).click();
}

test.describe("booking", () => {
  test("an admin can book a site visit", async ({ page }) => {
    const title = unique("Visit");

    await signIn(page, USERS.admin);
    await book(page, title);

    await expect(page.getByText("Appointment booked.")).toBeVisible();
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByText("Site visit").first()).toBeVisible();
  });

  test("rejects an end time before the start", async ({ page }) => {
    await signIn(page, USERS.admin);
    await page.goto("/appointments");
    await page.getByRole("button", { name: "Book appointment" }).click();

    await page.getByLabel("Title").fill(unique("Backwards"));
    // Fill end first, then an even later start, so the auto-correction on the
    // start field cannot quietly repair it.
    await page.getByLabel("Starts").fill(slot(3));
    await page.getByLabel("Ends").fill(slot(1));

    await page.getByRole("button", { name: "Book", exact: true }).click();

    await expect(
      page.getByText(/End time must be after the start/),
    ).toBeVisible();
  });

  test("refuses to double-book the same agent", async ({ page }) => {
    const first = unique("First");
    const second = unique("Second");
    // A distinct hour so parallel runs do not collide with each other.
    const start = slot(5);
    const end = slot(6);

    await signIn(page, USERS.admin);
    await book(page, first, { start, end });
    await expect(page.getByText("Appointment booked.")).toBeVisible();

    // Same agent, same window — the clash guard should refuse it.
    await book(page, second, { start, end });
    await expect(page.getByText(/clashes with/)).toBeVisible();
  });
});

test.describe("outcomes", () => {
  test("completing a site visit advances the lead", async ({ page }) => {
    const leadName = unique("Visitor");
    const title = unique("Advancing");

    await signIn(page, USERS.manager);

    // A lead to attach the visit to.
    await page.goto("/leads");
    await page.getByRole("button", { name: "Add lead" }).click();
    await page.getByLabel("Name").fill(leadName);
    await page.getByLabel("Phone").fill("9876543210");
    await page
      .getByRole("button", { name: "Add lead", exact: true })
      .last()
      .click();
    await expect(page.getByText("Lead added.")).toBeVisible();

    await book(page, title, { start: slot(8), end: slot(9), lead: leadName });
    await expect(page.getByText("Appointment booked.")).toBeVisible();

    await page.getByRole("button", { name: `Actions for ${title}` }).click();
    await page.getByRole("menuitem", { name: "Mark completed" }).click();
    await expect(page.getByText("Marked completed.")).toBeVisible();

    // The point of recording the outcome: the pipeline stays current.
    await page.goto("/leads");
    await page.getByRole("link", { name: leadName }).click();
    await expect(page.getByText("Site visit completed").first()).toBeVisible();
  });
});

test.describe("appointment permissions", () => {
  test("a viewer cannot book", async ({ page }) => {
    await signIn(page, USERS.viewer);
    await page.goto("/appointments");

    await expect(
      page.getByRole("heading", { name: "Appointments" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Book appointment" }),
    ).toHaveCount(0);
  });

  test("a sales executive can book", async ({ page }) => {
    await signIn(page, USERS.sales);
    await page.goto("/appointments");

    await expect(
      page.getByRole("button", { name: "Book appointment" }),
    ).toBeVisible();
  });
});
