import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test("anonymous users are redirected to /login", async ({ page }) => {
  await page.goto("/claims");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "כניסה" })).toBeVisible();
});

test("dev admin can sign in and reach /admin", async ({ page }) => {
  await loginAsDevAdmin(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "ניהול" })).toBeVisible();
});

test("page is RTL Hebrew", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
});
