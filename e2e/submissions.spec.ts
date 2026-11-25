import { expect, test } from "@playwright/test";
import { activityRow, addReceipt, loginAsDevAdmin } from "./helpers";

test.describe("מחכה להגשה (submission baskets)", () => {
  test("shows baskets or the calm empty state", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/submissions");
    await expect(page.getByRole("heading", { level: 1, name: "מחכה להגשה" })).toBeVisible();
    const cards = page.locator('[data-slot="basket-card"]');
    if ((await cards.count()) === 0) {
      await expect(page.getByText("אין קבלות שממתינות להגשה ✓")).toBeVisible();
      return;
    }
    const first = cards.first();
    await expect(first.getByRole("heading", { name: "הקבלות בסל" })).toBeVisible();
    await expect(first.getByRole("button", { name: /איך מגישים/ })).toBeVisible();
    // The ready-made text is collapsed until asked for.
    await expect(first.getByRole("button", { name: "העתקת הטקסט" })).toBeHidden();
    await first.getByRole("button", { name: "טקסט מוכן לשדה התיאור" }).click();
    await expect(first.getByRole("button", { name: "העתקת הטקסט" })).toBeVisible();
    await first.getByRole("button", { name: /הגשתי/ }).click();
    await expect(page.getByRole("dialog").getByText("הגשת את הבקשה?")).toBeVisible();
    await page.getByRole("button", { name: "עוד לא" }).click();
  });

  test("a new receipt waits in its basket with #serial, member name and entry time", async ({ page }) => {
    await loginAsDevAdmin(page);
    const { serial } = await addReceipt(page);
    // Who it was for, as shown in "מה עשיתי" (cell 2 = "עבור מי").
    await page.goto("/receipts");
    const memberCell = activityRow(page, serial).locator("td").nth(2);
    const member = (await memberCell.innerText()).replace("עבור:", "").trim();
    expect(member.length).toBeGreaterThan(0);

    await page.goto("/submissions");
    const item = page.locator('[data-slot="basket-receipt"]').filter({ hasText: new RegExp(`#${serial}(?!\\d)`) });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(member);
    await expect(item).toContainText(/נרשם \d{2}\.\d{2}\.\d{4}/);
  });

  test("merged PDF route requires login", async ({ request }) => {
    const res = await request.get(
      "/api/submissions/pdf?providerId=00000000-0000-4000-8000-000000000000&entitlementId=00000000-0000-4000-8000-000000000000&month=2026-01",
      { maxRedirects: 0 },
    );
    expect([401, 302, 307, 308]).toContain(res.status());
  });
});
