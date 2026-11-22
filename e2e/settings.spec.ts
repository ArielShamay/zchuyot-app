import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("settings", () => {
  test("index links to every section", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings");
    for (const [name, href] of [
      ["התראות", "/settings/notifications"],
      ["מלווים", "/settings/helpers"],
      ["הנתונים שלי", "/settings/data"],
      ["אבטחה", "/settings/security"],
    ] as const) {
      await expect(page.getByRole("main").getByRole("link", { name: new RegExp(name) }).first()).toHaveAttribute("href", href);
    }
  });

  test("notification preferences can be saved", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/notifications");
    await page.getByLabel("במייל").check();
    await page.getByLabel("יום בחודש (1–28)").fill("20");
    await page.getByLabel("לא להתריע: עדכון תעריפים").check();
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("ההגדרות נשמרו ✓")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("במייל")).toBeChecked();
    await expect(page.getByLabel("יום בחודש (1–28)")).toHaveValue("20");
  });

  test("owner can invite a helper and revoke the invitation", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/helpers");
    const email = `helper-${Date.now()}@example.com`;
    await page.getByLabel("כתובת מייל של המלווה").fill(email);
    await page.getByRole("button", { name: "שליחת הזמנה" }).click();
    await expect(page.getByText(email)).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("invitation-row").filter({ hasText: email }).getByRole("button", { name: "ביטול הזמנה" }).click();
    await expect(page.getByText(email)).toBeHidden({ timeout: 15_000 });
  });

  test("the last owner cannot be demoted", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/helpers");
    await page.getByTestId("member-row").first().getByRole("combobox").selectOption("helper_view");
    await expect(page.getByText("חייב להישאר לפחות בעלים אחד")).toBeVisible({ timeout: 10_000 });
  });

  test("invite page rejects a malformed link", async ({ page }) => {
    await page.goto("/invite?token=abc");
    await expect(page.getByText("הקישור להזמנה לא תקין")).toBeVisible();
  });

  test("data page: exports download and deletion needs the typed word", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/data");
    await expect(page.getByTestId("export-zip")).toBeVisible();
    const xlsx = await page.request.get("/api/export?format=xlsx");
    expect(xlsx.ok()).toBe(true);
    expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
    const zip = await page.request.get("/api/export");
    expect(zip.headers()["content-type"]).toContain("application/zip");
    await page.getByTestId("delete-trigger").click();
    await expect(page.getByTestId("delete-confirm-button")).toBeDisabled();
    await page.getByTestId("delete-confirm-input").fill("מחיקה");
    await expect(page.getByTestId("delete-confirm-button")).toBeEnabled();
    await page.getByRole("button", { name: "ביטול" }).click(); // never actually delete in e2e
  });

  test("import wizard: upload CSV, map columns, preview and import", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/data");
    const csv = [
      "תאריך,ספק,מוטב,תיאור,ביקשתי,התקבל,חודש קבלה,סטטוס",
      "1.10.2026,קליניקה בדיקה,בדיקה,פגישות,1000,800,10/26,טופל",
      "2.10.2026,קליניקה בדיקה,בדיקה,פגישות,500,,,הגשתי",
    ].join("\n");
    await page.getByTestId("import-file").setInputFiles({ name: "test.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
    await expect(page.getByRole("heading", { name: "התאמת עמודות" })).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("import-to-preview").click();
    await expect(page.getByTestId("import-stats")).toContainText("2 מתוך 2");
    await page.getByTestId("import-commit").click();
    await expect(page.getByTestId("import-summary")).toBeVisible({ timeout: 60_000 });
  });

  test("security page lists sessions", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "מכשירים מחוברים" })).toBeVisible();
    await expect(page.getByTestId("session-list")).toBeVisible({ timeout: 15_000 });
  });
});
