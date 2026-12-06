import { test, expect } from "./support/fixtures";

test("renders club analytics and switches ranges", async ({ page }) => {
  await page.goto("/app/reports");
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();

  for (const label of ["Total revenue", "POS revenue", "Booking revenue", "Rounds played"]) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }

  await expect(page.getByText("Ledger balanced", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Debits and credits match", { exact: false })).toBeVisible();

  const from = page.locator('input[type="date"]').nth(0);
  const before = await from.inputValue();

  await page.getByRole("button", { name: "7 days" }).click();
  await expect(from).not.toHaveValue(before);
  await expect(page.getByText("Daily revenue", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Ledger health", { exact: true })).toBeVisible();
});
