import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

// NOTE: these specs never click "בדיקת שינויים במקורות" (it would crawl the official site; robots policy).

test.beforeEach(async ({ page }) => {
  await loginAsDevAdmin(page);
});

test("admin overview shows catalog stats and the official-only banner", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "ניהול", level: 1 })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "מותר להזין רק מידע ממקור רשמי" })).toBeVisible();
  await expect(page.getByText("זכויות בקטלוג")).toBeVisible();
  await expect(page.getByTestId("last-check")).toBeVisible();
});

test("catalog list filters and opens an entitlement editor", async ({ page }) => {
  await page.goto("/admin/catalog");
  await expect(page.getByRole("heading", { name: "קטלוג זכויות", level: 1 })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "מותר להזין רק מידע ממקור רשמי" })).toBeVisible();
  await page.getByRole("combobox", { name: "סטטוס" }).selectOption("published");
  await page.getByRole("button", { name: "סינון" }).click();
  await expect(page).toHaveURL(/status=published/);
  const first = page.getByRole("table").getByRole("link").first();
  if ((await first.count()) === 0) test.skip(true, "catalog is empty in this environment");
  await first.click();
  await expect(page.getByRole("form", { name: "עריכת פרטי הזכות" })).toBeVisible();
  await expect(page.getByRole("button", { name: "שמירת שינויים" })).toBeVisible();
  // raw JSON fallback toggles and validates
  await page.getByRole("button", { name: "JSON גולמי" }).click();
  await page.getByLabel("JSON של כללי הזכאות").fill("{ not json");
  await page.getByRole("button", { name: "שמירת שינויים" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "JSON" })).toBeVisible();
});

test("add-rate form rejects a quote that is not in the official snapshot", async ({ page }) => {
  await page.goto("/admin/catalog");
  const first = page.getByRole("table").getByRole("link").first();
  if ((await first.count()) === 0) test.skip(true, "catalog is empty in this environment");
  await first.click();
  await page.getByText("הוספת גרסת תעריף").first().click();
  const form = page.getByRole("form", { name: "הוספת גרסת תעריף" });
  await form.getByLabel("שם התעריף").fill("בדיקה");
  await form.getByLabel(/סכום/).fill("123");
  await form.getByLabel("בתוקף מתאריך").fill("2026-01-01");
  const select = form.getByLabel("מקור רשמי");
  const options = await select.locator("option").count();
  if (options < 2) test.skip(true, "no official sources in this environment");
  await select.selectOption({ index: 1 });
  await form.getByLabel("ציטוט מהמקור (כלשונו)").fill("טקסט שלא קיים בשום מקור רשמי 123");
  await form.getByRole("button", { name: "הוספה" }).click();
  await expect(form.getByRole("alert")).toContainText("הציטוט לא נמצא");
});

test("sources page: check + import buttons, review queue", async ({ page }) => {
  await page.goto("/admin/sources");
  await expect(page.getByRole("heading", { name: "מקורות רשמיים", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "בדיקת שינויים במקורות" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "תור סקירה" })).toBeVisible();
  await page.getByRole("button", { name: "ייבוא קטלוג מחדש" }).click();
  await expect(page.getByTestId("import-report")).toBeVisible({ timeout: 60_000 });
});

test("users page lists the admin and protects the last admin", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "משתמשים", level: 1 })).toBeVisible();
  const row = page.getByTestId("user-row").filter({ hasText: "admin@zchuyot.local" });
  await expect(row).toBeVisible();
  const roleSelect = row.getByRole("combobox");
  await expect(roleSelect).toHaveValue("admin");
  // demoting yourself while you are the only admin is refused (the select snaps back)
  await roleSelect.selectOption("user");
  await expect(roleSelect).toHaveValue("admin");
  // cannot ban yourself
  await expect(row.getByRole("button", { name: "חסימה" })).toBeDisabled();
});
