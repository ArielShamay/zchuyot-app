import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;

test.describe("inquiries", () => {
  test("/inquiries opens the בירורים tab of משימות ובירורים", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/inquiries");
    await expect(page).toHaveURL(/\/tasks\?tab=inquiries$/);
    await expect(page.getByRole("heading", { level: 1, name: "משימות ובירורים" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "בירורים" })).toHaveAttribute("aria-selected", "true");
  });

  test("log a call with a follow-up date: it creates a 'לחזור ולבדוק' task", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/tasks?tab=inquiries");
    await page.waitForLoadState("networkidle");

    const topic = `בירור על תשלום ${Date.now()}`;
    await page.getByRole("button", { name: "תיעוד שיחה" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/נושא/).fill(topic);
    await dialog.getByLabel(/שם איש הקשר/).fill("דנה");
    await dialog.getByLabel(/מה סוכם/).fill("הובטח לחזור אלינו בשבוע הבא");
    const followUp = new Date(Date.now() + 5 * 24 * 3600 * 1000);
    await dialog.getByLabel(/לחזור ולבדוק בתאריך/).fill(ddmmyyyy(followUp));
    await dialog.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(topic)).toBeVisible();

    await page.getByRole("tab", { name: /^משימות/ }).click();
    const task = page.locator('[data-slot="task"]').filter({ hasText: `לחזור ולבדוק: ${topic}` });
    await expect(task).toBeVisible();
    await expect(task).toContainText("דיברתי עם: דנה");
    await expect(task.getByRole("link", { name: "לבירור" })).toHaveAttribute("href", "/tasks?tab=inquiries");
  });
});
