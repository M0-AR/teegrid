import { test, expect } from "./support/fixtures";
import { uniqueSuffix } from "./support/helpers";

test.describe("tee sheet", () => {
  test("books, checks in, and cancels a group", async ({ page }) => {
    const lastName = `PW${uniqueSuffix()}`;

    await page.goto("/app/tee-sheet");
    await expect(page.getByRole("heading", { name: "Tee sheet" })).toBeVisible();
    await expect(page.getByText("Tee times", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "New booking", exact: true }).first().click();

    const booking = page.getByRole("dialog");
    await expect(booking.getByRole("heading", { name: "Book a tee time" })).toBeVisible();
    await booking.locator("input").nth(0).fill("Test");
    await booking.locator("input").nth(1).fill(lastName);
    await booking.getByRole("button", { name: "Confirm booking" }).click();

    const bookedToast = page.getByRole("status").filter({ hasText: "Tee time booked" });
    await expect(bookedToast).toBeVisible();
    const bookingRef = (await bookedToast.textContent())?.match(/TG-[A-Z0-9]+/)?.[0] ?? "";
    expect(bookingRef).toMatch(/^TG-/);
    await expect(booking).toHaveCount(0);

    const search = page.getByPlaceholder("Search group or reference");
    await search.fill(bookingRef);
    const row = page.getByText(bookingRef, { exact: true }).first();
    await expect(row).toBeVisible();
    await row.click();

    const detail = page.getByRole("dialog");
    await expect(detail.getByText("Reference", { exact: true })).toBeVisible();
    await detail.getByRole("button", { name: "Check in group" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Group checked in" })).toBeVisible();
    await expect(page.getByText("Checked in", { exact: true }).first()).toBeVisible();

    await page.getByText(bookingRef, { exact: true }).first().click();

    const checkedInDetail = page.getByRole("dialog");
    await expect(checkedInDetail.getByText("Reference", { exact: true })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await checkedInDetail.getByRole("button", { name: "Cancel booking" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Booking updated" })).toBeVisible();
    await search.fill("");
    await expect(page.getByText("Ready for a new group").first()).toBeVisible();
  });

  test("opens and closes the generate tee times dialog", async ({ page }) => {
    await page.goto("/app/tee-sheet");
    await page.getByRole("button", { name: "Generate slots" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Generate tee times" })).toBeVisible();
    await expect(dialog.locator('input[type="time"]').nth(0)).toHaveValue("06:00");
    await expect(dialog.locator('input[type="time"]').nth(1)).toHaveValue("18:00");
    await expect(dialog.locator('input[type="number"]').nth(0)).toHaveValue("10");
    await expect(dialog.locator('input[type="number"]').nth(1)).toHaveValue("350");

    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  });
});

test("opens an open slot from the keyboard", async ({ page }) => {
  await page.goto("/app/tee-sheet");
  const slot = page.getByRole("button", { name: /· Open$/ }).first();
  await expect(slot).toBeVisible();
  await slot.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Book a tee time" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});
