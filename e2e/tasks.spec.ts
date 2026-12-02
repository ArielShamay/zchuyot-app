import { expect, test } from "@playwright/test";
import { loginAsDevAdmin, pickStatus } from "./helpers";

test.describe("tasks", () => {
  test("page has two tabs: משימות and בירורים", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    await expect(page.getByRole("heading", { level: 1, name: "משימות ובירורים" })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "משימות או בירורים" });
    await expect(tabs.getByRole("tab", { name: /^משימות/ })).toHaveAttribute("aria-selected", "true");
    await tabs.getByRole("tab", { name: "בירורים" }).click();
    await expect(page.getByRole("button", { name: "תיעוד שיחה" })).toBeVisible();
    await page.goto("/tasks?tab=inquiries");
    await expect(page.getByRole("tab", { name: "בירורים" })).toHaveAttribute("aria-selected", "true");
  });

  test("add a task with details, duration and a link; complete it", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    await page.waitForLoadState("networkidle");

    const title = `לתאם תור ${Date.now()}`;
    await page.getByRole("button", { name: "משימה חדשה" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/מה צריך לעשות/).fill(title);
    await dialog.getByLabel("פירוט").fill("להתקשר בבוקר");
    await dialog.getByLabel("כמה זמן ייקח").selectOption({ label: "חצי שעה" });
    const link = dialog.getByLabel(/קשור לספק, לבן משפחה או להחזר/);
    await link.selectOption({ index: 1 });
    await dialog.getByRole("button", { name: "הוספה", exact: true }).click();

    const task = page.locator('[data-slot="task"]').filter({ hasText: title });
    await expect(task).toBeVisible();
    await expect(task).toContainText("להתקשר בבוקר");
    await expect(task).toContainText("חצי שעה");
    await expect(task.getByRole("link")).toBeVisible();
    await expect(task.locator('[data-slot="task-status"]')).toHaveText("פתוחה");

    await page.getByRole("button", { name: `סימון כבוצעה: ${title}` }).click();
    await expect(page.getByText(title)).toBeHidden();
    await page.getByRole("tab", { name: /בוצעו/ }).click();
    await expect(page.getByText(title)).toBeVisible();
  });

  test("status pill picker: פתוחה → נדחתה → בוצעה", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    await page.waitForLoadState("networkidle");
    const title = `משימה לסטטוס ${Date.now()}`;
    await page.getByRole("button", { name: "משימה חדשה" }).click();
    await page.getByRole("dialog").getByLabel(/מה צריך לעשות/).fill(title);
    await page.getByRole("dialog").getByRole("button", { name: "הוספה", exact: true }).click();

    const task = page.locator('[data-slot="task"]').filter({ hasText: title });
    await expect(task.locator('[data-slot="task-status"]')).toHaveText("פתוחה");
    await pickStatus(page, task.locator('[data-slot="status-picker"]'), "snoozed");
    await expect(task).toBeHidden();
    await page.getByRole("tab", { name: /נדחו/ }).click();
    await expect(task.locator('[data-slot="task-status"]')).toHaveText("נדחתה");
    await pickStatus(page, task.locator('[data-slot="status-picker"]'), "done");
    await expect(task).toBeHidden();
    await page.getByRole("tab", { name: /בוצעו/ }).click();
    await expect(task.locator('[data-slot="task-status"]')).toHaveText("בוצעה");
  });

  test("system tasks are marked and cannot be deleted", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    const system = page.locator('[data-slot="task"][data-source="system"]').first();
    if ((await system.count()) === 0) test.skip(true, "no system tasks in this database");
    await expect(system.getByText("משימה אוטומטית")).toBeVisible();
    await expect(system.getByRole("button", { name: "מחיקה" })).toHaveCount(0);
  });

  test("edit a task and see its history (created, edited, update note)", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks");
    await page.waitForLoadState("networkidle");

    const title = `לשבת עם אודי ${Date.now()}`;
    await page.getByRole("button", { name: "משימה חדשה" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel(/מה צריך לעשות/).fill(title);
    await dialog.getByRole("button", { name: "היום", exact: true }).click();
    await dialog.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(page.locator('[data-slot="task"]').filter({ hasText: title })).toBeVisible();

    await page.getByRole("button", { name: `פתיחת המשימה: ${title}` }).click();
    const details = page.getByTestId("task-details");
    await expect(details.getByTestId("task-history")).toContainText("המשימה נוצרה");
    await details.getByTestId("task-note").fill("אודי יטפל בזה כשיחזור בעוד 19 יום");
    await details.getByRole("button", { name: "רישום העדכון" }).click();
    await expect(details.getByTestId("task-history")).toContainText("בעוד 19 יום");

    await details.getByTestId("task-edit").click();
    dialog = page.getByRole("dialog", { name: "עריכת משימה" });
    await dialog.getByRole("button", { name: "בעוד שבוע", exact: true }).click();
    await dialog.getByRole("button", { name: "שמירת השינויים" }).click();
    await expect(page.getByRole("dialog", { name: "עריכת משימה" })).toBeHidden();
    await expect(details.getByTestId("task-history")).toContainText("המשימה נערכה");
    await expect(details.getByTestId("task-history")).toContainText("עד מתי");
  });
});
