import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("providers", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("add a provider, open its card, add an approval", async ({ page }) => {
    await page.goto("/providers");
    await expect(page.getByRole("heading", { name: "ספקים", level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle"); // let React hydrate before opening the dialog (dev server)
    await page.getByRole("button", { name: "הוספת ספק" }).click();
    const name = `ספק בדיקה ${Date.now()}`;
    await page.getByLabel("שם הספק").fill(name);
    await page.getByRole("button", { name: "הוספת הספק" }).click();
    await expect(page).toHaveURL(/\/providers\/[0-9a-f-]{36}$/, { timeout: 30_000 }); // first hit compiles the page
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    // Approvals and the learned rate sit in the collapsed "מתקדם" section.
    const advanced = page.getByTestId("provider-advanced");
    await expect(advanced).not.toHaveAttribute("open");
    await advanced.locator("summary").click();
    await expect(page.getByRole("heading", { name: "התחייבויות" })).toBeVisible();
    // Linked tasks: add one from the provider card.
    const related = page.getByTestId("related-tasks");
    await expect(related).toContainText("אין משימות פתוחות כאן.");
    await related.getByRole("button", { name: "משימה", exact: true }).click();
    const taskDialog = page.getByRole("dialog");
    await expect(taskDialog).toContainText(`קשורה ל: ${name}`);
    const taskTitle = `לבקש חשבונית ${Date.now()}`;
    await taskDialog.getByLabel(/מה צריך לעשות/).fill(taskTitle);
    await taskDialog.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(related.getByText(taskTitle)).toBeVisible();
    await page.getByRole("button", { name: "הוספת התחייבות" }).click();
    await page.getByLabel("סוג הזכות").first().click();
    await page.getByRole("option").first().click();
    await page.getByLabel("מספר התחייבות").fill("E2E-1");
    await page.getByLabel("מכסת טיפולים").fill("10");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("מספר E2E-1")).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "ניצול המכסה" })).toBeVisible();
  });

  test("demo provider card shows history and the learned-rate area", async ({ page }) => {
    await page.goto("/providers");
    await page.getByRole("link", { name: /קליניקת אורן לוי/ }).click();
    await expect(page.getByRole("heading", { name: "קבלות אחרונות" })).toBeVisible({ timeout: 30_000 }); // dev-server compile
    await page.getByTestId("provider-advanced").locator("summary").click();
    await expect(page.getByRole("heading", { name: "תעריף שנלמד" })).toBeVisible();
  });
});
