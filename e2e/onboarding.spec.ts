import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("onboarding", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("steps can be saved or skipped and end with a link to /rights", async ({ page }) => {
    await page.goto("/onboarding");
    await expect(page.getByRole("progressbar")).toBeVisible();

    // step 1: save the profile
    await page.getByLabel("אחוז נכות").fill("40");
    await page.getByLabel("פוסט טראומה (PTSD)").check();
    await page.getByRole("button", { name: "שמירה והמשך" }).click();

    // step 2: add a child with a birth date
    await expect(page.getByRole("heading", { name: "מי עוד במשפחה" })).toBeVisible();
    await page.getByLabel("שם").fill("ילד לבדיקה");
    await page.getByLabel("תאריך לידה").fill("01.02.2019");
    await page.getByRole("button", { name: "הוספה" }).click();
    await expect(page.getByRole("list", { name: "בני משפחה שנוספו" })).toContainText("ילד לבדיקה");
    await page.getByRole("button", { name: "המשך" }).click();

    // step 3: skip providers, finish
    await expect(page.getByRole("heading", { name: /ספקים/ })).toBeVisible();
    await page.getByRole("button", { name: "סיום" }).click();
    await expect(page.getByRole("heading", { name: "מוכנים" })).toBeVisible();
    // Invite the spouse / a helper from the finish step.
    const share = page.getByTestId("onboarding-share");
    await expect(share.getByRole("heading", { name: /לשתף/ })).toBeVisible();
    await expect(share.getByRole("link", { name: "להזמנה" })).toHaveAttribute("href", "/settings/helpers");
    await page.getByRole("link", { name: "לצפייה בזכויות" }).click();
    await expect(page).toHaveURL(/\/rights$/, { timeout: 30_000 }); // first hit compiles the page (dev server)
  });

  test("every step can be skipped", async ({ page }) => {
    await page.goto("/onboarding");
    await page.getByRole("button", { name: "אדלג בינתיים" }).click();
    await expect(page.getByRole("heading", { name: "מי עוד במשפחה" })).toBeVisible();
    await page.getByRole("button", { name: "אדלג בינתיים" }).first().click();
    await expect(page.getByRole("heading", { name: /ספקים/ })).toBeVisible();
  });

  test("profile settings edit the same fields", async ({ page }) => {
    await page.goto("/settings/profile");
    await expect(page.getByTestId("profile-form")).toBeVisible();
    // Fields that were dropped from the profile.
    for (const gone of ["מחוז", "הורה יחידני", "תאריך הכרה"]) await expect(page.getByTestId("profile-form").getByText(gone)).toHaveCount(0);
    await page.getByLabel("אחוז נכות").fill("55");
    await page.getByRole("button", { name: "שמירה" }).click();
    await expect(page.getByText("נשמר ✓").first()).toBeVisible();
  });
});
