import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("home", () => {
  test("shows greeting, status line and the add-receipt button (or the first-run CTA)", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const firstRun = page.getByRole("link", { name: "להתחלה" });
    if (await firstRun.isVisible().catch(() => false)) {
      await expect(firstRun).toHaveAttribute("href", "/onboarding");
      return;
    }
    await expect(page.getByTestId("home-status")).toContainText(/הכל בסדר|שכדאי לעשות/);
    await expect(page.getByTestId("home-add-receipt")).toHaveAttribute("href", "/receipts/new");
    // Quick actions: what I did, waiting for submission, tasks.
    const main = page.getByRole("main");
    for (const [name, href] of [
      ["מה עשיתי", "/receipts"],
      ["מחכה להגשה", "/submissions"],
      ["משימות", "/tasks"],
    ] as const) {
      await expect(main.getByRole("link", { name, exact: true }).first()).toHaveAttribute("href", href);
    }
    await expect(page.getByRole("heading", { name: "מה דורש אותי עכשיו" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "כסף", exact: true })).toBeVisible();
  });

  test("snoozing a card confirms and refreshes the list", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/");
    const snooze = page.getByRole("button", { name: "תזכיר לי מחר" }).first();
    if (!(await snooze.isVisible().catch(() => false))) {
      test.skip(true, "no action cards in this dataset");
      return;
    }
    await snooze.click();
    await expect(page.getByText("בסדר, נזכיר לך מחר.")).toBeVisible();
  });
});
