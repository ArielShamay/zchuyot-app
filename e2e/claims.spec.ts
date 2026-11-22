import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("claims", () => {
  test("list is grouped by what the person needs to do", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    await expect(page.getByRole("heading", { level: 1, name: "בקשות" })).toBeVisible();
    const rows = page.locator('[data-slot="claim-row"]');
    if ((await rows.count()) === 0) {
      await expect(page.getByText("עוד אין בקשות")).toBeVisible();
      return;
    }
    await expect(page.locator("[data-section]").first()).toBeVisible();
    await expect(page.getByLabel("סינון בקשות")).toBeVisible();
  });

  test("detail shows money, timeline and the call card", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    const row = page.locator('[data-slot="claim-row"]').first();
    if ((await row.count()) === 0) test.skip(true, "no claims in this database");
    await row.getByRole("link").click();
    await expect(page.getByRole("heading", { name: "הכסף בבקשה" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "מה קרה עד עכשיו" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "פרטים לשיחה עם המוקד" })).toBeVisible();
    await expect(page.getByRole("button", { name: "העתקת הפרטים" })).toBeVisible();
  });

  test("a draft claim can be marked as submitted", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    const draft = page
      .locator('[data-slot="claim-row"][data-status="draft"], [data-slot="claim-row"][data-status="ready"]')
      .first();
    if ((await draft.count()) === 0) test.skip(true, "no draft claim in this database");
    await draft.getByRole("link").click();
    await page.locator('[data-primary="true"]').click();
    await expect(page.getByRole("dialog").getByText(/הגשת/).first()).toBeVisible();
    await page.getByRole("button", { name: "כן, הגשתי" }).click();
    await expect(page.locator('[data-slot="claim-status-badge"][data-status="submitted"]')).toBeVisible();
  });

  test("rejecting asks for a reason and shows the appeal deadline", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    const row = page
      .locator('[data-slot="claim-row"][data-status="submitted"], [data-slot="claim-row"][data-status="in_review"]')
      .first();
    if ((await row.count()) === 0) test.skip(true, "no submitted claim in this database");
    await row.getByRole("link").click();
    await page.getByRole("button", { name: "הבקשה נדחתה" }).click();
    await expect(page.getByText("ערעור עד").first()).toBeVisible();
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("סיבת הדחייה");
  });

  test("unknown claim id shows a friendly message", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims/not-a-real-id");
    await expect(page.getByRole("heading", { level: 1, name: "הבקשה לא נמצאה" })).toBeVisible();
  });
});
