import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("providers", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("add a provider, open its card, add an approval", async ({ page }) => {
    await page.goto("/providers");
    await expect(page.getByRole("heading", { name: "ספקים", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "הוספת ספק" }).click();
    const name = `ספק בדיקה ${Date.now()}`;
    await page.getByLabel("שם הספק").fill(name);
    await page.getByRole("button", { name: "הוספת הספק" }).click();
    await expect(page).toHaveURL(/\/providers\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "התחייבויות" })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "קבלות אחרונות" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "תעריף שנלמד" })).toBeVisible();
  });
});
