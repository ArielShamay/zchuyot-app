import { expect, test, type Page } from "@playwright/test";
import { activityRow, addReceipt, loginAsDevAdmin, openReceiptExtra, pickStatus } from "./helpers";

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/** "dd.mm.yyyy · HH:mm" / "dd.mm.yyyy" -> sortable "yyyymmddHHmm". */
function sortable(text: string): string {
  const m = text.match(/(\d{2})\.(\d{2})\.(\d{4})(?:\D+(\d{2}):(\d{2}))?/);
  if (!m) return "";
  return `${m[3]}${m[2]}${m[1]}${m[4] ?? "00"}${m[5] ?? "00"}`;
}

/** Texts of one column (td index, the #serial cell is 0) of every row in the activity table. */
async function columnTexts(page: Page, tdIndex: number): Promise<string[]> {
  return page.locator('[data-slot="activity-row"]').evaluateAll(
    (rows, i) => rows.map((r) => (r.querySelectorAll("td")[i] as HTMLElement | undefined)?.textContent ?? ""),
    tdIndex,
  );
}

test.describe("receipts", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("add form opens directly: five fields first, the rest collapsed, then the done screen", async ({ page }) => {
    await page.goto("/receipts/new");
    await expect(page.getByRole("heading", { name: "מה עשית?" })).toBeVisible();
    // No capture step and no OCR any more.
    await expect(page.getByRole("button", { name: "הזנה ידנית בלי קובץ" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "צילום או העלאת הקבלה" })).toHaveCount(0);

    // Field order: what for, for whom, provider, date, amount.
    const labels = await page
      .locator('section[aria-labelledby="details-heading"] [data-slot="form-field"] > label')
      .evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace("(לא חובה)", "").trim()));
    expect(labels.slice(0, 5)).toEqual(["על מה ההחזר?", "עבור מי", "ספק", expect.stringMatching(/^תאריך/), "סכום"]);
    await expect(page.getByLabel("סוג הזכות")).toHaveCount(0);
    await expect(page.getByLabel("סכום ששילמת")).toHaveCount(0);

    // provider / beneficiary / entitlement defaults come from the most recent receipt of the demo household
    await expect(page.getByRole("combobox", { name: /ספק/ })).not.toHaveValue("");

    // VAT, receipt number and note are in the collapsed "פרטים נוספים"; the file is in the collapsed "צירוף קבלה".
    await expect(page.getByTestId("receipt-extra")).toBeVisible();
    await expect(page.getByLabel("מספר קבלה")).toBeHidden();
    await expect(page.getByLabel("הסכום כולל מע״מ")).toBeHidden();
    await expect(page.getByTestId("attach-file")).not.toHaveAttribute("open");
    await openReceiptExtra(page);
    await expect(page.getByRole("switch", { name: /הסכום כולל מע״מ/ })).toBeVisible();
    await expect(page.getByLabel("הערה")).toBeVisible();

    // The "already submitted?" question defaults to "עוד לא".
    const already = page.getByTestId("already-submitted");
    await expect(already.getByRole("radio", { name: "עוד לא" })).toBeChecked();

    await page.getByLabel("סכום", { exact: true }).fill("350");
    await page.getByLabel("מספר קבלה").fill(`e2e-${Date.now()}`);
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    const dup = page.getByRole("alertdialog");
    const done = page.getByRole("heading", { name: "נשמר ✓" });
    await expect(done.or(dup)).toBeVisible();
    if (await dup.isVisible()) await dup.getByRole("button", { name: "זו קבלה אחרת, לשמור" }).click();
    await expect(done).toBeVisible();
    await expect(page.getByTestId("done-serials")).toHaveText(/#\d+/);
    await expect(page.getByText("צפוי לחזור").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "למחכה להגשה" })).toHaveAttribute("href", "/submissions");
    await expect(page.getByRole("link", { name: "לבית" })).toBeVisible();
    await page.getByRole("button", { name: "הוספה נוספת" }).click();
    await expect(page.getByRole("heading", { name: "מה עשית?" })).toBeVisible();
  });

  test("validation is calm and a duplicate receipt gets a gentle dialog", async ({ page }) => {
    await page.goto("/receipts/new");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(page.getByText("כדאי להזין את הסכום ששולם.")).toBeVisible();

    const number = `dup-${Date.now()}`;
    for (let i = 0; i < 2; i++) {
      if (i === 1) {
        await page.goto("/receipts/new");
        await page.waitForLoadState("networkidle");
      }
      await page.getByLabel("תאריך", { exact: false }).first().fill("01.10.2026");
      await page.getByLabel("סכום", { exact: true }).fill("123");
      await openReceiptExtra(page);
      await page.getByLabel("מספר קבלה").fill(number);
      await page.getByRole("button", { name: "שמירה", exact: true }).click();
      if (i === 0) {
        // An earlier run may already have saved the same receipt: keep this one too.
        const dup = page.getByRole("alertdialog");
        await expect(page.getByRole("heading", { name: "נשמר ✓" }).or(dup)).toBeVisible();
        if (await dup.isVisible()) await dup.getByRole("button", { name: "זו קבלה אחרת, לשמור" }).click();
        await expect(page.getByRole("heading", { name: "נשמר ✓" })).toBeVisible();
      }
    }
    await expect(page.getByRole("alertdialog")).toContainText("נראה שהקבלה הזו כבר קיימת");
    await page.getByRole("button", { name: "פתיחת הקבלה הקיימת" }).click();
    await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/, { timeout: 30_000 }); // first hit compiles the page (dev server)
  });

  test("optional file: attach inside the form, no automatic reading, save", async ({ page }) => {
    await page.goto("/receipts/new");
    await page.waitForLoadState("networkidle");
    const attach = page.getByTestId("attach-file");
    await attach.locator("summary").click();
    const name = `receipt-${Date.now()}.png`;
    await attach.locator('[data-slot="file-drop"] input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.from(String(Date.now()))]) });
    await expect(page.getByTestId("attached-file")).toBeVisible();
    await expect(page.getByRole("img", { name: "תצוגה מקדימה של הקבלה" })).toBeVisible();
    // No OCR: nothing is read from the file, the form stays as it was.
    await expect(page.getByText(/קורא את הקבלה|מילאנו/)).toHaveCount(0);
    await page.getByLabel("סכום", { exact: true }).fill("200");
    await openReceiptExtra(page);
    await page.getByLabel("מספר קבלה").fill(`up-${Date.now()}`);
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(page.getByRole("heading", { name: "נשמר ✓" })).toBeVisible();
  });

  test("already submitted: recorded as הוגשה, shows up first in מה עשיתי, and the status picker sets שולמה", async ({ page }) => {
    const { serial } = await addReceipt(page, { submitted: true, reference: `REF-${Date.now()}` });
    await expect(page.getByRole("link", { name: "לבקשה" })).toHaveAttribute("href", /\/claims\/[0-9a-f-]{36}$/);

    await page.goto("/receipts");
    await expect(page.getByRole("heading", { level: 1, name: "מה עשיתי" })).toBeVisible();
    await expect(page.getByTestId("activity-table")).toBeVisible();
    // Default sort is "newest entered": the receipt just added is the first row.
    await expect(page.locator('[data-slot="activity-row"]').first().getByTestId("receipt-serial")).toHaveText(`#${serial}`);
    const row = activityRow(page, serial);
    const picker = row.locator('[data-slot="status-picker"]');
    await expect(picker).toContainText("הוגשה");

    await pickStatus(page, picker, "paid");
    await expect(activityRow(page, serial).locator('[data-slot="status-picker"]')).toContainText("שולמה", { timeout: 20_000 });
  });

  test("מה עשיתי: table with serials and entry time, sorted by entry; ?sort=service sorts by receipt date", async ({ page }) => {
    await page.goto("/receipts");
    await expect(page.getByRole("heading", { level: 1, name: "מה עשיתי" })).toBeVisible();
    await expect(page.getByTestId("activity-table")).toBeVisible();
    const rows = page.locator('[data-slot="activity-row"]');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.first().getByTestId("receipt-serial")).toHaveText(/^#\d+$/);
    await expect(page.getByLabel("סדר")).toHaveValue("created");

    // Column 1 = entry date + time ("נרשם"): newest first.
    const created = (await columnTexts(page, 1)).map(sortable);
    expect(created.every((c) => c.length === 12)).toBe(true);
    expect([...created].sort().reverse()).toEqual(created);

    await page.goto("/receipts?sort=service");
    await expect(page.getByLabel("סדר")).toHaveValue("service");
    // Column 4 = receipt (service) date: newest first.
    const service = (await columnTexts(page, 4)).map(sortable);
    expect(service.every((s) => s.length === 12)).toBe(true);
    expect([...service].sort().reverse()).toEqual(service);
  });

  test("list filters, detail page, edit and delete dialogs", async ({ page }) => {
    await page.goto("/receipts");
    await page.getByLabel("חיפוש", { exact: true }).fill("דמו");
    await page.getByRole("button", { name: "הצגה" }).click();
    await expect(page).toHaveURL(/q=/);
    await page.locator('[data-slot="activity-row"]').first().locator('a[href^="/receipts/"]').click();
    await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/^#\d+/);
    await expect(page.getByText("צפוי לחזור").first()).toBeVisible();
    await expect(page.locator('[data-slot="status-picker"]').first()).toBeVisible();
    await page.getByRole("button", { name: "עריכת הקבלה" }).click();
    await expect(page.getByRole("dialog")).toContainText("עריכת הקבלה");
    await page.getByRole("button", { name: "ביטול" }).click();
    await page.getByRole("button", { name: "מחיקת הקבלה" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("למחוק את הקבלה?");
    await page.getByRole("button", { name: "ביטול" }).click();
  });

  test("a task added from a receipt page is listed there and on /tasks", async ({ page }) => {
    const { serial } = await addReceipt(page);
    await page.getByRole("link", { name: "לפרטי הקבלה" }).click();
    await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/);
    const related = page.getByTestId("related-tasks");
    await expect(related).toContainText("אין משימות פתוחות כאן.");
    await related.getByRole("button", { name: "משימה", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(`#${serial}`);
    const title = `לדבר עם הספק על קבלה ${serial} ${Date.now()}`;
    await dialog.getByLabel(/מה צריך לעשות/).fill(title);
    await dialog.getByRole("button", { name: "הוספה", exact: true }).click();
    await expect(related.getByText(title)).toBeVisible();

    await page.goto("/tasks");
    const task = page.locator('[data-slot="task"]').filter({ hasText: title });
    await expect(task).toBeVisible();
    // The task links back to the receipt it was added from.
    await expect(task.getByRole("link", { name: "לקבלה" })).toHaveAttribute("href", /\/receipts\/[0-9a-f-]{36}$/);
  });
});
