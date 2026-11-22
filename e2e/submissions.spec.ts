import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("monthly submission basket", () => {
  test("shows baskets or the calm empty state", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/submissions");
    await expect(page.getByRole("heading", { level: 1, name: "סל הגשה חודשי" })).toBeVisible();
    const cards = page.locator('[data-slot="basket-card"]');
    if ((await cards.count()) === 0) {
      await expect(page.getByText("אין קבלות שממתינות להגשה ✓")).toBeVisible();
      return;
    }
    const first = cards.first();
    await expect(first.getByRole("heading", { name: "הקבלות בסל" })).toBeVisible();
    await expect(first.getByRole("button", { name: /איך מגישים/ })).toBeVisible();
    await expect(first.getByRole("button", { name: "העתקת הטקסט" })).toBeVisible();
    await first.getByRole("button", { name: /הגשתי/ }).click();
    await expect(page.getByRole("dialog").getByText("הגשת את הבקשה?")).toBeVisible();
    await page.getByRole("button", { name: "עוד לא" }).click();
  });

  test("merged PDF route requires login", async ({ request }) => {
    const res = await request.get(
      "/api/submissions/pdf?providerId=00000000-0000-4000-8000-000000000000&entitlementId=00000000-0000-4000-8000-000000000000&month=2026-01",
      { maxRedirects: 0 },
    );
    expect([401, 302, 307, 308]).toContain(res.status());
  });
});
