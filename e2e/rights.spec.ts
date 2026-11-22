import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("rights map", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("groups, search and a full entitlement card", async ({ page }) => {
    await page.goto("/rights");
    await expect(page.getByRole("heading", { level: 1, name: "מפת הזכויות" })).toBeVisible();
    for (const title of ["אני כבר משתמש", "כנראה מגיע לי ועוד לא מימשתי", "לבדיקה"]) {
      await expect(page.getByRole("heading", { level: 2, name: new RegExp(title) })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: /לא רלוונטי כרגע/ })).toBeVisible();

    expect(await page.getByTestId("right-card").count()).toBeGreaterThan(0);
    await page.getByLabel("חיפוש", { exact: true }).fill("zzz-לא-קיים");
    await expect(page.getByTestId("right-card")).toHaveCount(0);
    await page.getByLabel("חיפוש", { exact: true }).fill("");

    await page.getByTestId("right-card").first().getByRole("link").click();
    await expect(page.getByTestId("rights-disclaimer")).toContainText("יש לאמת מול האגף");
    await expect(page.getByTestId("entitlement-controls")).toBeVisible();
  });

  test("household status can be set on the card", async ({ page }) => {
    await page.goto("/rights");
    await page.getByTestId("right-card").first().getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle"); // let React hydrate before interacting (dev server)
    // The DB is shared by the mobile and desktop runs: pick a status that is not already selected so a change event fires.
    const target = (await page.getByRole("radio", { name: "לבדיקה" }).isChecked()) ? "לא רלוונטי עבורי" : "לבדיקה";
    await page.getByRole("radio", { name: target }).check({ force: true });
    await expect(page.getByText("נשמר ✓").first()).toBeVisible();
  });

  test("unknown code shows a calm message", async ({ page }) => {
    await page.goto("/rights/no-such-code");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("לא מצאנו את הזכות הזו")).toBeVisible();
  });
});
