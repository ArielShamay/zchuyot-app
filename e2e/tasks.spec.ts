import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("tasks", () => {
  test("add and complete a manual task", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { level: 1, name: "משימות" })).toBeVisible();

    const title = `לתאם תור ${Date.now()}`;
    await page.getByRole("button", { name: "משימה חדשה" }).click();
    await page.getByLabel(/מה צריך לעשות/).fill(title);
    await page.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.getByText(title)).toBeVisible();

    await page.getByRole("button", { name: `סימון כבוצעה: ${title}` }).click();
    await expect(page.getByText(title)).toBeHidden();
    await page.getByRole("tab", { name: /בוצעו/ }).click();
    await expect(page.getByText(title)).toBeVisible();
  });

  test("system tasks are marked and cannot be deleted", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    const system = page.locator('[data-slot="task"][data-source="system"]').first();
    if ((await system.count()) === 0) test.skip(true, "no system tasks in this database");
    await expect(system.getByText("משימה אוטומטית")).toBeVisible();
    await expect(system.getByRole("button", { name: "מחיקה" })).toHaveCount(0);
  });
});
