import { test, expect } from "./support/fixtures";

test.use({ viewport: { width: 390, height: 844 } });

test("opens the mobile navigation and reaches the tee sheet", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: /Good morning/i })).toBeVisible();

  await page.getByRole("button", { name: "Menu", exact: true }).click();

  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Tee sheet" })).toBeVisible();
  await nav.getByRole("link", { name: "Tee sheet" }).click();

  await expect(page).toHaveURL(/\/app\/tee-sheet$/);
  await expect(page.getByRole("heading", { name: "Tee sheet" })).toBeVisible();
});
