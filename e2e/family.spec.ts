import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

test("family: members with age and grade, add and edit", async ({ page }) => {
  await loginAsDevAdmin(page);
  await page.goto("/family");
  await expect(page.getByRole("heading", { name: "משפחה", level: 1 })).toBeVisible();
  await expect(page.getByText(/כיתה|גן/).first()).toBeVisible();
  await page.getByRole("button", { name: "הוספת בן משפחה" }).click();
  const name = `ילד בדיקה ${Date.now()}`;
  await page.getByLabel("שם", { exact: true }).fill(name);
  await page.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: `עריכה: ${name}` }).click();
  await page.getByLabel("תאריך לידה").fill("10.05.2018");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("listitem", { name }).getByText(/· גיל \d+/)).toBeVisible();
});
