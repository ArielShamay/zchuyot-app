import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test.describe("notifications", () => {
  test("bell is in the header and /notifications renders (list or calm empty state)", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/");
    const bell = page.getByTestId("notification-bell");
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("heading", { name: "התראות", level: 1 })).toBeVisible();
    const list = page.getByTestId("notification-list");
    if (await list.isVisible().catch(() => false)) {
      const markAll = page.getByRole("button", { name: "סימון הכל כנקרא" });
      if (await markAll.isVisible().catch(() => false)) {
        await markAll.click();
        await expect(markAll).toBeHidden({ timeout: 10_000 });
      }
    } else {
      await expect(page.getByText("אין התראות חדשות")).toBeVisible();
    }
  });

  test("dev-only run-daily-jobs button works for the platform admin", async ({ page }) => {
    await loginAsDevAdmin(page);
    await page.goto("/settings");
    await page.getByTestId("run-daily-jobs").click();
    await expect(page.getByText(/הושלם:/)).toBeVisible({ timeout: 60_000 });
    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: "התראות", level: 1 })).toBeVisible();
  });
});
