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
  // Each member card lists its tasks, with "+ משימה" linked to that member.
  const related = page.getByRole("listitem", { name }).getByTestId("related-tasks");
  await expect(related).toContainText("אין משימות פתוחות כאן.");
  await related.getByRole("button", { name: "משימה", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(`קשורה ל: ${name}`);
  const taskTitle = `לחדש אישור ${Date.now()}`;
  await page.getByRole("dialog").getByLabel(/מה צריך לעשות/).fill(taskTitle);
  await page.getByRole("dialog").getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(related.getByText(taskTitle)).toBeVisible();
});
