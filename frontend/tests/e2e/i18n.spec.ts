import { test, expect } from "./support/fixtures";

test("switches the authenticated app to Arabic RTL and back", async ({ page }) => {
  await page.goto("/app");

  await page.getByRole("button", { name: "Toggle language" }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("link", { name: "لوحة التحكم", exact: true })).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await page.getByRole("button", { name: "Toggle language" }).click();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toBeVisible();
});
