import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

// Runs against the seeded demo household "משפחת כהן (דמו)" (payments incl. a split, a payslip with an unmatched line).

test.describe("money", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("dashboard shows the six numbers, a breakdown table and the payments list", async ({ page }) => {
    await page.goto("/money");
    await expect(page.getByRole("heading", { level: 1, name: "כסף" })).toBeVisible();
    // Three main numbers up front; the other three in "עוד נתונים" (open by default only when something needs attention).
    const stats = page.getByTestId("money-stats");
    for (const label of ["התקבל", "בדרך", "טרם הוגש"]) {
      await expect(stats.getByText(label, { exact: true })).toBeVisible();
    }
    for (const label of ["השתתפות עצמית", "פער לא מוסבר", "כסף שנכנס ולא זוהה"]) {
      await expect(stats.getByText(label, { exact: true })).toHaveCount(0);
    }
    const more = page.getByTestId("money-more-stats");
    if ((await more.getAttribute("open")) === null) await more.locator("summary").click();
    await expect(more).toHaveAttribute("open");
    for (const label of ["השתתפות עצמית", "פער לא מוסבר", "כסף שנכנס ולא זוהה"]) {
      await expect(more.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole("navigation", { name: "בחירת שנה" })).toBeVisible();
    await page.getByRole("radio", { name: "לפי מי שקיבל את השירות" }).check({ force: true });
    await expect(page.getByTestId("breakdown-table")).toBeVisible();
    await expect(page.getByTestId("payments-list")).toBeVisible();
  });

  test("manual payment can be added and then allocated", async ({ page }) => {
    await page.goto("/money");
    await page.getByRole("button", { name: "הוספת תשלום ידנית" }).click();
    const form = page.getByTestId("add-payment-form");
    await form.getByLabel("תאריך קבלה").fill("01.06.2026");
    await form.getByLabel("סכום", { exact: true }).fill("250");
    await form.getByRole("button", { name: "שמירת התשלום" }).click();
    await expect(page.getByTestId("add-payment-form")).toBeHidden();
    await expect(page.getByText("טרם שויך").first()).toBeVisible();
  });

  test("payslip list, detail with line matching and the monthly summary", async ({ page }) => {
    await page.goto("/money/payslips");
    await expect(page.getByRole("heading", { level: 1, name: "תלושים" })).toBeVisible();
    await expect(page.getByTestId("payslip-intake")).toBeVisible();
    await page.getByTestId("payslip-columns-help").locator("summary").click();
    await page.locator('a[href^="/money/payslips/"]').first().click();
    await expect(page.getByTestId("payslip-summary")).toBeVisible();
    await expect(page.getByTestId("payslip-line").first()).toBeVisible();
    // The unmatched line offers: manual split or "not a refund".
    const open = page.locator('[data-testid="payslip-line"][data-matched="false"]').first();
    await expect(open.getByRole("button", { name: "לא קשור להחזר" })).toBeVisible();
    await open.getByRole("button", { name: "שיוך ידני או פיצול" }).click();
    await expect(open.getByTestId("allocation-editor")).toBeVisible();
    await expect(open.getByRole("button", { name: "פיצול ליעד נוסף" })).toBeVisible();
  });

  test("manual payslip entry opens the review form (nothing saved yet)", async ({ page }) => {
    await page.goto("/money/payslips");
    await page.getByRole("button", { name: "הזנת שורות ידנית" }).click();
    await expect(page.getByTestId("payslip-review")).toBeVisible();
    await page.getByRole("button", { name: "אישור ושמירה" }).click();
    await expect(page.getByTestId("payslip-review").getByRole("alert")).toContainText("חודש");
  });

  test("grants calendar lists 12 months", async ({ page }) => {
    await page.goto("/money/grants");
    await expect(page.getByRole("heading", { level: 1, name: "לוח מענקים" })).toBeVisible();
    const months = page.getByTestId("grant-month");
    if ((await months.count()) > 0) await expect(months).toHaveCount(12);
    // Without a profile the calendar explains what it is waiting for.
    else await expect(page.getByText("הלוח מחכה לפרופיל")).toBeVisible();
  });
});
