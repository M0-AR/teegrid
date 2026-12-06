import { test, expect } from "./support/fixtures";
import { uniqueSuffix } from "./support/helpers";

test("creates, edits, and archives a customer", async ({ page }) => {
  const stamp = uniqueSuffix();
  const firstName = "Playwright";
  const lastName = `PW${stamp}`;
  const email = `pw.${stamp}@example.com`;

  await page.goto("/app/customers");
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();

  await page.getByRole("button", { name: "Add customer" }).first().click();

  const form = page.getByRole("dialog");
  await expect(form.getByRole("heading", { name: "New customer" })).toBeVisible();
  await form.locator("input").nth(0).fill(firstName);
  await form.locator("input").nth(1).fill(lastName);
  await form.getByPlaceholder("name@example.com").fill(email);
  await form.getByPlaceholder("+966 5X XXX XXXX").fill("+966 500000000");
  await form.getByPlaceholder("member, vip, corporate").fill("playwright, vip");
  await form.getByRole("button", { name: "Save customer" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Customer added" })).toBeVisible();

  const detail = page.getByRole("dialog");
  await expect(detail.getByRole("heading", { name: `${firstName} ${lastName}` })).toBeVisible();
  await expect(detail.getByText(email)).toBeVisible();

  await detail.getByRole("button", { name: "Edit", exact: true }).click();

  const edit = page.getByRole("dialog");
  await expect(edit.getByRole("heading", { name: "Edit customer" })).toBeVisible();
  await edit.getByPlaceholder("+966 5X XXX XXXX").fill("+966 511111111");
  await edit.getByRole("button", { name: "Save changes" }).click();

  await expect(page.getByRole("status").filter({ hasText: "Customer updated" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("+966 511111111")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Archive customer" })
    .click();

  await expect(page.getByRole("status").filter({ hasText: "Archive customer" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const search = page.getByPlaceholder("Search name, email, phone, or reference");
  await search.fill(lastName);
  await expect(page.getByText("No customers match that search.")).toBeVisible();
});
