import { expect, test } from "@playwright/test";
import { loginAsDevAdmin } from "./helpers";

// Navigation from src/config/nav.ts: bottom bar on mobile, grouped floating side menu on desktop, /more for the rest.

test.describe("navigation", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDevAdmin(page);
  });

  test("mobile bottom bar: בית · מה עשיתי · ＋ · משימות · עוד", async ({ page }) => {
    test.skip(test.info().project.name !== "mobile", "bottom bar is mobile only");
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "ניווט ראשי" });
    const links = nav.getByRole("link");
    await expect(links).toHaveCount(5);
    const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs).toEqual(["/", "/receipts", "/receipts/new", "/tasks", "/more"]);
    await expect(nav.getByRole("link", { name: "מה עשיתי" })).toHaveAttribute("href", "/receipts");
    await expect(nav.getByRole("link", { name: "הוספת קבלה" })).toHaveAttribute("href", "/receipts/new");
    await expect(nav.getByRole("link", { name: "משימות" })).toHaveAttribute("href", "/tasks");
    await expect(nav.getByText("בירורים")).toHaveCount(0);

    // /inquiries lives under משימות now: the tab stays active there.
    await page.goto("/tasks?tab=inquiries");
    await expect(nav.getByRole("link", { name: "משימות" })).toHaveAttribute("aria-current", "page");
    await page.goto("/receipts");
    await expect(nav.getByRole("link", { name: "מה עשיתי" })).toHaveAttribute("aria-current", "page");
  });

  test("/more lists the secondary destinations", async ({ page }) => {
    await page.goto("/more");
    const main = page.getByRole("main");
    const expected: [string, string][] = [
      ["בקשות", "/claims"],
      ["מחכה להגשה", "/submissions"],
      ["כסף", "/money"],
      ["תלושים", "/money/payslips"],
      ["זכויות", "/rights"],
      ["ספקים", "/providers"],
      ["משפחה", "/family"],
      ["מסמכים", "/documents"],
      ["הגדרות", "/settings"],
    ];
    const hrefs = await main.getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs).toEqual(expected.map(([, h]) => h));
    for (const [name, href] of expected) await expect(main.getByRole("link", { name: new RegExp(name) }).first()).toHaveAttribute("href", href);
    await expect(main.getByText("סל הגשה חודשי")).toHaveCount(0);
    await expect(main.getByText("בירורים")).toHaveCount(0);
  });

  test("desktop side menu groups: ראשי, כסף, המידע שלי", async ({ page }) => {
    test.skip(test.info().project.name !== "desktop", "side menu is desktop only");
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "ניווט ראשי" });
    const groups = await nav.locator("p").allInnerTexts();
    expect(groups.slice(0, 3)).toEqual(["ראשי", "כסף", "המידע שלי"]);
    const hrefs = await nav.getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs.slice(0, 11)).toEqual([
      "/",
      "/receipts",
      "/tasks",
      "/submissions",
      "/claims",
      "/money",
      "/money/payslips",
      "/rights",
      "/documents",
      "/providers",
      "/family",
    ]);
    await expect(nav.getByRole("link", { name: "מחכה להגשה" })).toBeVisible();
    await expect(nav.getByText("בירורים")).toHaveCount(0);
  });
});
