import { expect, type Page } from "@playwright/test";

/** Logs in through the temporary dev-admin button on /login. */
export async function loginAsDevAdmin(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "כניסת מנהל (סביבת פיתוח)" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await expect(page.getByRole("status").filter({ hasText: "כניסת מנהל זמנית" })).toBeVisible();
}
