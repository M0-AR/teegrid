import { test, expect } from "./support/fixtures";

test.describe("authentication", () => {
  test("guards app routes and rejects bad credentials", async ({ page }) => {
    await page.goto("/app/tee-sheet");

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: /Welcome back to the club/i }),
    ).toBeVisible();

    await page.locator('input[autocomplete="current-password"]').fill("wrong-password");
    await page.getByRole("button", { name: "Enter the club" }).click();

    await expect(page.getByText("Email or password is incorrect")).toBeVisible();
  });

  test("signs in, survives a reload, and signs out", async ({ page }) => {
    await page.goto("/login");

    await page.locator('input[autocomplete="organization"]').fill("riyadh-golf-club");
    await page.locator('input[autocomplete="email"]').fill("owner@riyadhgolf.sa");
    await page.locator('input[autocomplete="current-password"]').fill("TeeGrid!2026");
    await page.getByRole("button", { name: "Enter the club" }).click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();

    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login$/);
  });
});
