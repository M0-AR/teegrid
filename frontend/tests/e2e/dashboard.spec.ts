import { test, expect } from "./support/fixtures";

test.describe("dashboard", () => {
  test("shows live club metrics and keeps the session", async ({ page }) => {
    await page.goto("/app");

    await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();

    for (const label of ["Revenue today", "Tee bookings", "Customers", "Occupancy"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }

    await expect(page.getByText("Lifetime profiles", { exact: true })).toBeVisible();
    await expect(page.getByText(/· Riyadh\./)).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();
  });

  test("returns real comparison metrics from the bootstrap API", async ({ request }) => {
    const apiURL = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:4000";
    const login = await request.post(`${apiURL}/api/auth/login`, {
      data: {
        slug: "riyadh-golf-club",
        email: "owner@riyadhgolf.sa",
        password: "TeeGrid!2026",
      },
    });

    expect(login.ok()).toBeTruthy();

    const response = await request.get(`${apiURL}/api/bootstrap`);
    expect(response.ok()).toBeTruthy();

    const body = await response.json();
    expect(body.metrics).toEqual(
      expect.objectContaining({
        todayBookings: expect.any(Number),
        todayRevenueCents: expect.any(Number),
        yesterdayBookings: expect.any(Number),
        yesterdayRevenueCents: expect.any(Number),
        customers: expect.any(Number),
        newCustomers7d: expect.any(Number),
        todaySlots: expect.any(Number),
        todayBookedSlots: expect.any(Number),
        yesterdaySlots: expect.any(Number),
        yesterdayBookedSlots: expect.any(Number),
        products: expect.any(Number),
      }),
    );
    expect(body.metrics.todayBookedSlots).toBeLessThanOrEqual(body.metrics.todaySlots);
    expect(body.metrics.yesterdayBookedSlots).toBeLessThanOrEqual(
      body.metrics.yesterdaySlots,
    );
  });

  test("navigates with the command palette", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();
    await page.keyboard.press("Control+k");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder("Search anything").fill("customers");
    await dialog.getByRole("button", { name: /^Customers/ }).click();

    await expect(page).toHaveURL(/\/app\/customers$/);
    await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  });

  test("keeps the notifications placeholder inert", async ({ page }) => {
    await page.goto("/app");

    await page.getByRole("button", { name: "Notifications" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
