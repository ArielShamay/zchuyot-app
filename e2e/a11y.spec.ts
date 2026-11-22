import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { appRoutes, authRoutes } from "./routes";
import { loginAsDevAdmin } from "./helpers";

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

test.describe("a11y: auth routes", () => {
  for (const route of authRoutes) {
    test(`no serious/critical axe violations on ${route}`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });
  }
});

test.describe("a11y: app routes", () => {
  test("every placeholder route has no serious/critical axe violations", async ({ page }) => {
    test.setTimeout(600_000); // ~35 routes, each compiled on first hit by the dev server
    await loginAsDevAdmin(page);
    for (const route of appRoutes) {
      await page.goto(route);
      await expect(page.locator("main#main")).toBeVisible();
      await expect(page.locator("h1").first()).toBeVisible();
      const violations = await seriousViolations(page);
      expect(violations, `${route}: ${violations.map((v) => v.id).join(", ")}`).toEqual([]);
    }
  });
});
