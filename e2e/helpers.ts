import { expect, type Locator, type Page } from "@playwright/test";

/** Logs in through the temporary dev-admin button on /login. */
export async function loginAsDevAdmin(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "כניסת מנהל (סביבת פיתוח)" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await expect(page.getByRole("status").filter({ hasText: "כניסת מנהל זמנית" })).toBeVisible();
}

/** Opens the collapsed "פרטים נוספים" section of the receipt form (no-op when already open). */
export async function openReceiptExtra(page: Page) {
  const trigger = page.getByTestId("receipt-extra").getByRole("button", { name: /פרטים נוספים/ });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(page.getByLabel("מספר קבלה")).toBeVisible();
}

export type AddedReceipt = { serial: number; amount: number; receiptNumber: string };

/**
 * Adds one receipt through /receipts/new with the smart defaults of the demo household (what for / for whom / provider /
 * today), a unique receipt number and an amount. `submitted` answers "כבר הגשת את זה באתר משרד הביטחון?" with "כן, הגשתי".
 * Ends on the done screen and returns the new serial number.
 */
export async function addReceipt(page: Page, opts: { submitted?: boolean; amount?: number; reference?: string } = {}): Promise<AddedReceipt> {
  const amount = opts.amount ?? 100 + Math.floor(Math.random() * 800);
  const receiptNumber = `e2e-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  await page.goto("/receipts/new");
  await expect(page.getByRole("heading", { name: "מה עשית?" })).toBeVisible();
  await page.waitForLoadState("networkidle"); // let React hydrate before typing (dev server)
  await page.getByLabel("סכום", { exact: true }).fill(String(amount));
  await openReceiptExtra(page);
  await page.getByLabel("מספר קבלה").fill(receiptNumber);
  if (opts.submitted) {
    await page.getByTestId("already-submitted").getByRole("radio", { name: "כן, הגשתי" }).check({ force: true });
    if (opts.reference) await page.getByLabel("מספר פנייה מהאגף").fill(opts.reference);
    await page.getByRole("button", { name: "שמירה כהוגש", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "שמירה", exact: true }).click();
  }
  // Same provider + date + amount + person as an earlier run: this is a different receipt, keep it.
  const done = page.getByRole("heading", { name: opts.submitted ? "נרשם כהוגש ✓" : "נשמר ✓" });
  const dup = page.getByRole("alertdialog");
  await expect(done.or(dup)).toBeVisible({ timeout: 20_000 });
  if (await dup.isVisible()) await dup.getByRole("button", { name: "זו קבלה אחרת, לשמור" }).click();
  await expect(done).toBeVisible({ timeout: 20_000 });
  const serials = await page.getByTestId("done-serials").innerText();
  const m = serials.match(/#(\d+)/);
  expect(m, `serial in "${serials}"`).not.toBeNull();
  return { serial: Number(m![1]), amount, receiptNumber };
}

/** The row of one receipt in the "מה עשיתי" table, by its #serial. */
export function activityRow(page: Page, serial: number): Locator {
  return page
    .locator('[data-slot="activity-row"]')
    .filter({ has: page.getByTestId("receipt-serial").getByText(`#${serial}`, { exact: true }) });
}

/** Opens a status picker and picks one option (by its value, e.g. "paid"). */
export async function pickStatus(page: Page, picker: Locator, value: string) {
  await picker.click();
  await page.locator(`[data-status-option="${value}"]`).click();
}
