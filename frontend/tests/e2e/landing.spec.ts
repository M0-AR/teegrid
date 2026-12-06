import { test, expect } from "./support/fixtures";

test.describe("landing page", () => {
  test("presents the club pitch and links into the demo", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Run the whole club",
    );
    const demoLink = page.getByRole("link", { name: "Enter the demo club" }).first();
    await expect(demoLink).toHaveAttribute("href", "/login");

    await demoLink.click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: /Welcome back to the club/i }),
    ).toBeVisible();
  });

  test("switches the public site to Arabic RTL and back", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "العربية" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(
      page.getByRole("link", { name: "دخول النادي التجريبي" }).first(),
    ).toBeVisible();

    await page.getByRole("button", { name: "English" }).click();

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });
});
