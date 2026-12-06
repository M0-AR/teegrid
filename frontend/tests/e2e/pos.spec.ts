import { test, expect } from "./support/fixtures";

test("charges and voids a point-of-sale order", async ({ page }) => {
  await page.goto("/app/pos");
  await expect(page.getByRole("heading", { name: "Point of sale" })).toBeVisible();

  await page.getByRole("button", { name: /Arabic Coffee/ }).click();
  await expect(page.getByText("Arabic Coffee", { exact: true }).first()).toBeVisible();

  const charge = page.getByRole("button", { name: /^Charge/ });
  await expect(charge).toBeEnabled();
  const initialTotal = await charge.textContent();

  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(charge).not.toHaveText(initialTotal ?? "");

  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await charge.click();

  await expect(page.getByRole("status").filter({ hasText: "Order charged" })).toBeVisible();

  const receipt = page.getByRole("dialog");
  await expect(receipt.getByRole("heading", { name: /Receipt/ })).toBeVisible();
  await expect(receipt.getByText("Paid", { exact: true })).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await receipt.getByRole("button", { name: "Void order" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Order voided" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Void", { exact: true }).first()).toBeVisible();
});
