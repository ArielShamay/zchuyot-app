import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("documents vault: upload, search, preview, delete", async ({ page }) => {
  await loginAsDevAdmin(page);
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "מסמכים", level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle"); // let React hydrate before opening the dialog (dev server)
  await page.getByRole("button", { name: "העלאת מסמך" }).first().click();
  const name = `letter-${Date.now()}.png`;
  await page.getByRole("dialog").locator('input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.from(name)]) });
  await page.getByLabel("סוג המסמך").selectOption("letter");
  await page.getByRole("button", { name: "העלאה", exact: true }).click();
  await expect(page.getByText(name)).toBeVisible();
  await page.getByLabel("חיפוש", { exact: true }).fill(name);
  await page.getByRole("button", { name: "הצגה" }).click();
  await expect(page.getByText(name).first()).toBeVisible();
  await page.getByRole("button", { name: `תצוגה מקדימה: ${name}` }).click();
  await expect(page.getByRole("img", { name })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: `מחיקה: ${name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "מחיקה", exact: true }).click();
  await expect(page.getByText(name)).toHaveCount(0);
});
