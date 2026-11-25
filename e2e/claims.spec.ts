import { expect, test, type Page } from "@playwright/test";
import { addReceipt, loginAsDevAdmin, pickStatus } from "./helpers";

/** Adds a receipt marked "כן, הגשתי" (which creates a submitted claim) and opens that claim. */
async function openOwnSubmittedClaim(page: Page) {
  await addReceipt(page, { submitted: true });
  await page.getByRole("link", { name: "לבקשה" }).click();
  await expect(page).toHaveURL(/\/claims\/[0-9a-f-]{36}$/);
  await expect(page.locator('[data-slot="claim-status-badge"][data-status="submitted"]')).toBeVisible();
}

const claimPicker = (page: Page) => page.getByRole("main").locator('[data-slot="status-picker"]').first();

test.describe("claims", () => {
  test("list is grouped by what the person needs to do, with a status picker per row and no board view", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    await expect(page.getByRole("heading", { level: 1, name: "בקשות" })).toBeVisible();
    // The table / board switch is gone.
    await expect(page.getByRole("radiogroup", { name: "תצוגה" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "לוח" })).toHaveCount(0);
    const rows = page.locator('[data-slot="claim-row"]');
    if ((await rows.count()) === 0) {
      await expect(page.getByText("עוד אין בקשות")).toBeVisible();
      return;
    }
    await expect(page.locator("[data-section]").first()).toBeVisible();
    await expect(page.getByLabel("סינון בקשות")).toBeVisible();
    await expect(rows.first().locator('[data-slot="status-picker"]')).toBeVisible();
    if (test.info().project.name === "desktop") {
      const headers = await page.locator("[data-section]").first().getByRole("columnheader").allInnerTexts();
      expect(headers.map((h) => h.trim())).toEqual(["בקשה", "הוגשה", "סכום ששולם", "החזר צפוי", "סטטוס"]);
      expect(headers).not.toContain("ספק");
    }
  });

  test("detail shows money, timeline, call card and linked tasks; no old status-buttons section", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims");
    const row = page.locator('[data-slot="claim-row"]').first();
    if ((await row.count()) === 0) test.skip(true, "no claims in this database");
    await row.getByRole("link").click();
    await expect(page.getByRole("heading", { name: "הכסף בבקשה" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "מה קרה עד עכשיו" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "פרטים לשיחה עם המוקד" })).toBeVisible();
    await expect(page.getByRole("button", { name: "העתקת הפרטים" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "משימות של הבקשה" })).toBeVisible();
    await expect(page.getByTestId("related-tasks").getByRole("button", { name: "משימה", exact: true })).toBeVisible();
    await expect(claimPicker(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "עדכון סטטוס" })).toHaveCount(0);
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

  test("status picker: rejected asks for an optional note and shows the appeal deadline", async ({ page }) => {
    await loginAsDevAdmin(page);
    await openOwnSubmittedClaim(page);
    await pickStatus(page, claimPicker(page), "rejected");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "נדחתה" })).toBeVisible();
    const reason = `חסרה חשבונית ${Date.now()}`;
    await dialog.getByLabel("הערה").fill(reason);
    await dialog.getByRole("button", { name: "עדכון" }).click();
    await expect(page.locator('[data-slot="claim-status-badge"][data-status="rejected"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(`סיבת הדחייה: ${reason}`)).toBeVisible();
    await expect(page.getByText("אפשר לערער עד").first()).toBeVisible();
  });

  test("status picker: partially paid asks for an amount; then 'הכסף התקבל ✓' marks the claim paid", async ({ page }) => {
    await loginAsDevAdmin(page);
    await openOwnSubmittedClaim(page);
    await expect(page.getByTestId("money-received")).toBeVisible();

    await pickStatus(page, claimPicker(page), "partially_paid");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "שולמה חלקית" })).toBeVisible();
    // The amount is required.
    await dialog.getByRole("button", { name: "עדכון" }).click();
    await expect(dialog.getByRole("alert")).toContainText("כמה התקבל");
    await dialog.getByLabel("כמה התקבל").fill("40");
    await dialog.getByRole("button", { name: "עדכון" }).click();
    await expect(page.locator('[data-slot="claim-status-badge"][data-status="partially_paid"]')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("money-received").click();
    await expect(page.locator('[data-slot="claim-status-badge"][data-status="paid"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("money-received")).toHaveCount(0);
  });

  test("unknown claim id shows a friendly message", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/claims/not-a-real-id");
    await expect(page.getByRole("heading", { level: 1, name: "הבקשה לא נמצאה" })).toBeVisible();
  });
});
