import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

// Runs against the seeded demo household (claims in every status, a closed claim with a gap, a rejected claim).

test.describe("final round", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("home: calm status line, at most 3 cards, no big numbers", async ({ page }) => {
    await page.goto("/");
    const status = page.getByTestId("home-status");
    await expect(status).toBeVisible();
    await expect(status).not.toContainText(/\d{2,}/);
    expect(await page.locator('[data-slot="action-card"]').count()).toBeLessThanOrEqual(3);
  });

  test("claims deep links: ?gap=unexplained and ?status=in_transit", async ({ page }) => {
    await page.goto("/claims?gap=unexplained");
    await expect(page.getByTestId("claims-active-filter")).toContainText("פער לא מוסבר");
    await page.goto("/claims?status=rejected");
    await expect(page.getByTestId("claims-active-filter")).toBeVisible();
    for (const s of await page.locator('[data-slot="claim-row"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-status")))) expect(s).toBe("rejected");
    await page.goto("/money");
    const href = await page.getByTestId("money-stats").getByRole("link", { name: /בדרך/ }).getAttribute("href");
    expect(href).toContain("/claims?status=in_transit");
  });

  test("rights: filters come from the URL and stay in it", async ({ page }) => {
    await page.goto("/rights?q=טיפול");
    await expect(page.getByLabel("חיפוש")).toHaveValue("טיפול");
    await page.getByLabel("חיפוש").fill("מענק");
    await expect(page).toHaveURL(/q=%D7%9E%D7%A2%D7%A0%D7%A7|q=מענק/);
    await page.getByLabel("תחום").selectOption({ index: 1 });
    await expect(page).toHaveURL(/area=/);
  });

  test("claim detail: add a payment to a submitted claim, and resubmit a rejected one", async ({ page }) => {
    await page.goto("/claims?status=submitted,in_review");
    const row = page.locator('[data-slot="claim-row"]').first();
    if ((await row.count()) > 0) {
      await row.getByRole("link").click();
      await page.getByTestId("add-claim-payment").click();
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("סכום", { exact: true }).fill("10");
      await dlg.getByRole("button", { name: "שמירה ושיוך לבקשה" }).click();
      await expect(page.getByText("התקבל תשלום").first()).toBeVisible({ timeout: 30_000 });
    }
    // Earlier runs (other project) may already have resubmitted some rejected claims: find one that still offers it.
    await page.goto("/claims?status=rejected");
    const hrefs = await page.locator('[data-slot="claim-row"] a').evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    let found = false;
    for (const h of hrefs) {
      await page.goto(h!);
      if (await page.getByTestId("resubmit-claim").isVisible().catch(() => false)) {
        found = true;
        break;
      }
    }
    if (!found) test.skip(true, "no rejected claim with receipts left");
    await page.getByTestId("resubmit-claim").click();
    await page.getByRole("button", { name: "יצירת בקשה חדשה" }).click();
    await expect(page.locator('[data-slot="claim-status-badge"][data-status="draft"]')).toBeVisible();
    await expect(page.getByTestId("resubmission-links")).toContainText("הוגשה מחדש מבקשה");
  });
});
