import { test, expect } from "./support/fixtures";
import { uniqueSuffix } from "./support/helpers";

test.describe("settings", () => {
  test("navigates every settings tab", async ({ page }) => {
    await page.goto("/app/settings");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    await page.getByRole("tab", { name: /Club/ }).click();
    await expect(page.getByPlaceholder("Riyadh Golf Club")).toHaveValue("Riyadh Golf Club");
    await expect(page.locator('input[value="riyadh-golf-club"]')).toBeDisabled();

    await page.getByPlaceholder("Riyadh Golf Club").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("The club needs a name.")).toBeVisible();
    await page.getByPlaceholder("Riyadh Golf Club").fill("Riyadh Golf Club");

    await page.getByRole("tab", { name: /Branding/ }).click();
    await expect(page.getByText("Primary colour", { exact: true }).first()).toBeVisible();

    await page.getByRole("tab", { name: /Team/ }).click();
    await expect(page.getByText("Team members", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Add team member" }).click();
    const teamDialog = page.getByRole("dialog");
    await expect(teamDialog.getByRole("heading", { name: "New team member" })).toBeVisible();
    await teamDialog.getByRole("button", { name: "Create member" }).click();
    await expect(teamDialog.getByText("A name and email are required.")).toBeVisible();
    await teamDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(teamDialog).toHaveCount(0);

    await page.getByRole("tab", { name: /Custom fields/ }).click();
    await expect(page.getByRole("button", { name: "Add field" })).toBeVisible();

    await page.getByRole("tab", { name: /Automations/ }).click();
    await expect(page.getByRole("button", { name: "Add automation" })).toBeVisible();

    await page.getByRole("tab", { name: /Workspaces/ }).click();
    await expect(page.getByRole("button", { name: "Add workspace" })).toBeVisible();

    await page.getByRole("tab", { name: /Audit log/ }).click();
    await expect(page.getByText("Audit log", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Filter by entity")).toBeVisible();

    await page.getByRole("tab", { name: /Integrations/ }).click();
    await expect(
      page.getByText("Connect the tools your club already loves."),
    ).toBeVisible();
  });

  test("creates, updates, and removes a custom field", async ({ page }) => {
    const stamp = uniqueSuffix();
    const label = `PW Field ${stamp}`;
    const updatedLabel = `${label} Updated`;
    const key = `pw_${stamp}`.toLowerCase().replace(/[^a-z0-9_]/g, "");

    await page.goto("/app/settings");
    await page.getByRole("tab", { name: /Custom fields/ }).click();
    await page.getByRole("button", { name: "Add field" }).click();

    const create = page.getByRole("dialog");
    await expect(create.getByRole("heading", { name: "Add field" })).toBeVisible();
    await create.getByPlaceholder("Handicap", { exact: true }).fill(label);
    await create.getByPlaceholder("handicap", { exact: true }).fill(key);
    await create.getByRole("button", { name: "Create" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Field created" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Edit ${label}` })).toBeVisible();

    await page.getByRole("button", { name: `Edit ${label}` }).click();

    const edit = page.getByRole("dialog");
    await expect(edit.getByRole("heading", { name: "Edit custom field" })).toBeVisible();
    await edit.getByPlaceholder("Handicap", { exact: true }).fill(updatedLabel);
    await edit.getByRole("button", { name: "Update" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Field updated" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Remove ${updatedLabel}` })).toBeVisible();

    await page.getByRole("button", { name: `Remove ${updatedLabel}` }).click();

    const confirm = page.getByRole("dialog");
    await expect(
      confirm.getByRole("heading", { name: "Remove this custom field?" }),
    ).toBeVisible();
    await confirm.getByRole("button", { name: "Remove field" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Field removed" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Edit ${updatedLabel}` })).toHaveCount(0);
  });
});
