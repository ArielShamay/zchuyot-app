import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("inquiries", () => {
  test("log a call", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/inquiries");
    await expect(page.getByRole("heading", { level: 1, name: "בירורים" })).toBeVisible();

    const topic = `בירור על תשלום ${Date.now()}`;
    await page.getByRole("button", { name: "תיעוד שיחה" }).first().click();
    await page.getByLabel(/נושא/).fill(topic);
    await page.getByLabel(/שם איש הקשר/).fill("דנה");
    await page.getByLabel(/מה סוכם/).fill("הובטח לחזור אלינו בשבוע הבא");
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(page.getByText(topic)).toBeVisible();
  });
});
