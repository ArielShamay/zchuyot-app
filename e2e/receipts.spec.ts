import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.describe("receipts", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("manual entry: add a receipt in one confirmation screen and see the expected refund", async ({ page }) => {
    await page.goto("/receipts/new");
    await page.getByRole("button", { name: "הזנה ידנית בלי קובץ" }).click();
    await expect(page.getByRole("heading", { name: "בדיקה אחרונה לפני שמירה" })).toBeVisible();
    // provider / beneficiary / entitlement defaults come from the most recent receipt of the demo household
    await expect(page.getByRole("combobox", { name: /ספק/ })).not.toHaveValue("");
    await page.getByLabel("סכום ששילמת").fill("350");
    await page.getByLabel("מספר קבלה").fill(`e2e-${Date.now()}`);
    await page.getByRole("button", { name: "שמירת הקבלה" }).click();
    await expect(page.getByRole("heading", { name: "הקבלה נשמרה" })).toBeVisible();
    await expect(page.getByText("צפוי לחזור").first()).toBeVisible();
    await expect(page.getByText(/נוספה לסל ההגשה/)).toBeVisible();
    await expect(page.getByRole("link", { name: "לבית" })).toBeVisible();
    await page.getByRole("button", { name: "קבלה נוספת" }).click();
    await expect(page.getByRole("heading", { name: "צילום או העלאת הקבלה" })).toBeVisible();
  });

  test("validation is calm and a duplicate receipt gets a gentle dialog", async ({ page }) => {
    await page.goto("/receipts/new");
    await page.getByRole("button", { name: "הזנה ידנית בלי קובץ" }).click();
    await page.getByRole("button", { name: "שמירת הקבלה" }).click();
    await expect(page.getByText("כדאי להזין את הסכום ששולם.")).toBeVisible();

    const number = `dup-${Date.now()}`;
    for (let i = 0; i < 2; i++) {
      if (i === 1) {
        await page.goto("/receipts/new");
        await page.getByRole("button", { name: "הזנה ידנית בלי קובץ" }).click();
      }
      await page.getByLabel("תאריך", { exact: false }).first().fill("01.10.2026");
      await page.getByLabel("סכום ששילמת").fill("123");
      await page.getByLabel("מספר קבלה").fill(number);
      await page.getByRole("button", { name: "שמירת הקבלה" }).click();
    }
    await expect(page.getByRole("alertdialog")).toContainText("נראה שהקבלה הזו כבר קיימת");
    await page.getByRole("button", { name: "פתיחת הקבלה הקיימת" }).click();
    await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/);
  });

  test("upload a file: stored, OCR status shown, graceful fallback", async ({ page }) => {
    await page.goto("/receipts/new");
    const name = `receipt-${Date.now()}.png`;
    await page.locator('[data-slot="file-drop"] input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.from(String(Date.now()))]) });
    await expect(page.getByRole("heading", { name: "בדיקה אחרונה לפני שמירה" })).toBeVisible();
    await expect(page.getByRole("img", { name: "תצוגה מקדימה של הקבלה" })).toBeVisible();
    // OCR either fills fields or explains that manual entry is fine; it never blocks saving
    await expect(page.getByRole("status").filter({ hasText: /קורא את הקבלה|מילאנו|לא הצלחנו|אפשר למלא/ }).first()).toBeVisible();
    await page.getByLabel("סכום ששילמת").fill("200");
    await page.getByLabel("מספר קבלה").fill(`up-${Date.now()}`);
    await page.getByRole("button", { name: "שמירת הקבלה" }).click();
    await expect(page.getByRole("heading", { name: "הקבלה נשמרה" })).toBeVisible();
  });

  test("list filters, detail page, edit and delete dialogs", async ({ page }) => {
    await page.goto("/receipts");
    await expect(page.getByRole("heading", { name: "קבלות", level: 1 })).toBeVisible();
    await page.getByLabel("חיפוש", { exact: true }).fill("דמו");
    await page.getByRole("button", { name: "הצגה" }).click();
    await expect(page).toHaveURL(/q=/);
    await page.getByRole("link").filter({ hasText: /₪/ }).first().click();
    await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/);
    await expect(page.getByText("צפוי לחזור").first()).toBeVisible();
    await page.getByRole("button", { name: "עריכת הקבלה" }).click();
    await expect(page.getByRole("dialog")).toContainText("עריכת הקבלה");
    await page.getByRole("button", { name: "ביטול" }).click();
    await page.getByRole("button", { name: "מחיקת הקבלה" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("למחוק את הקבלה?");
    await page.getByRole("button", { name: "ביטול" }).click();
  });
});
