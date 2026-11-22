import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({
  env: { VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined, VAPID_SUBJECT: "mailto:t@t.t" },
}));
vi.mock("@/server/email", () => ({ sendMail: vi.fn() }));

import { dispatch } from "./dispatch";
import { renderNotificationEmail, sendEmail } from "./email";
import { sendPush } from "./push";
import { isQuietHours, localMinutes, nextQuietEnd, parseTimeOfDay } from "./quiet-hours";
import type { NotificationChannel, NotificationPayload } from "./types";

// Israel: UTC+2 in winter (IST), UTC+3 in summer (IDT).
const winter = (h: number, m = 0) => new Date(Date.UTC(2025, 0, 15, h - 2, m)); // 15 Jan, local h:m
const summer = (h: number, m = 0) => new Date(Date.UTC(2025, 6, 15, h - 3, m)); // 15 Jul, local h:m

describe("quiet hours (Asia/Jerusalem)", () => {
  it("parses HH:MM and HH:MM:SS", () => {
    expect(parseTimeOfDay("21:00")).toBe(1260);
    expect(parseTimeOfDay("08:30:00")).toBe(510);
    expect(parseTimeOfDay("25:00")).toBeNull();
    expect(parseTimeOfDay("x")).toBeNull();
  });
  it("converts to local minutes with DST", () => {
    expect(localMinutes(winter(21, 30))).toBe(21 * 60 + 30);
    expect(localMinutes(summer(21, 30))).toBe(21 * 60 + 30);
  });
  it("handles a window that wraps midnight (21:00-08:00)", () => {
    for (const mk of [winter, summer]) {
      expect(isQuietHours(mk(20, 59), "21:00", "08:00")).toBe(false);
      expect(isQuietHours(mk(21, 0), "21:00", "08:00")).toBe(true);
      expect(isQuietHours(mk(23, 59), "21:00", "08:00")).toBe(true);
      expect(isQuietHours(mk(0, 0), "21:00", "08:00")).toBe(true);
      expect(isQuietHours(mk(7, 59), "21:00:00", "08:00:00")).toBe(true);
      expect(isQuietHours(mk(8, 0), "21:00", "08:00")).toBe(false);
      expect(isQuietHours(mk(12, 0), "21:00", "08:00")).toBe(false);
    }
  });
  it("handles a same-day window and the disabled (equal) window", () => {
    expect(isQuietHours(winter(13, 0), "12:00", "14:00")).toBe(true);
    expect(isQuietHours(winter(14, 0), "12:00", "14:00")).toBe(false);
    expect(isQuietHours(winter(3, 0), "00:00", "00:00")).toBe(false);
    expect(isQuietHours(winter(3, 0), "garbage", "08:00")).toBe(false);
  });
  it("uses Israel local time, not the server's", () => {
    // 19:30 UTC in January is 21:30 in Israel -> quiet; in July it is 22:30 -> quiet; 17:30 UTC July = 20:30 -> not quiet.
    expect(isQuietHours(new Date(Date.UTC(2025, 0, 15, 19, 30)), "21:00", "08:00")).toBe(true);
    expect(isQuietHours(new Date(Date.UTC(2025, 6, 15, 17, 30)), "21:00", "08:00")).toBe(false);
  });
  it("computes the next quiet end", () => {
    expect(nextQuietEnd(winter(23, 0), "08:00").toISOString()).toBe(winter(8, 0).toISOString().replace("2025-01-15", "2025-01-16"));
    expect(nextQuietEnd(winter(5, 15), "08:00").toISOString()).toBe(winter(8, 0).toISOString());
    expect(nextQuietEnd(winter(8, 0), "08:00").getTime() - winter(8, 0).getTime()).toBe(24 * 3600_000);
  });
});

const n: NotificationPayload = { kind: "claim_deadline", title: "הגשה בקרוב", body: "נשארו 3 ימים להגשת הבקשה", url: "/claims/1" };

function fakeChannel(name: "email" | "push", results = [{ ok: true } as const]): NotificationChannel & { send: ReturnType<typeof vi.fn> } {
  return { name, send: vi.fn(async () => [...results]) };
}

describe("dispatch", () => {
  const prefs = { channels: ["in_app", "email", "push"], quietHoursStart: "21:00", quietHoursEnd: "08:00", mutedKinds: ["muted_kind"] };

  it("sends on allowed channels outside quiet hours", async () => {
    const email = fakeChannel("email");
    const push = fakeChannel("push");
    const out = await dispatch(n, prefs, { email: "a@b.c" }, { now: winter(12), channels: [email, push] });
    expect(out.inApp).toBe(true);
    expect(out.sent.map((s) => s.channel)).toEqual(["email", "push"]);
    expect(out.deferred).toBeUndefined();
  });

  it("defers outbound channels during quiet hours but still reports in-app", async () => {
    const email = fakeChannel("email");
    const out = await dispatch(n, prefs, { email: "a@b.c" }, { now: winter(22), channels: [email] });
    expect(email.send).not.toHaveBeenCalled();
    expect(out.inApp).toBe(true);
    expect(out.deferred?.channels).toEqual(["email"]);
    expect(out.deferred?.until.getTime()).toBe(nextQuietEnd(winter(22), "08:00").getTime());
  });

  it("respects channel prefs (in_app only -> nothing outbound)", async () => {
    const email = fakeChannel("email");
    const out = await dispatch(n, { ...prefs, channels: ["in_app"] }, {}, { now: winter(12), channels: [email] });
    expect(email.send).not.toHaveBeenCalled();
    expect(out).toMatchObject({ inApp: true, sent: [] });
  });

  it("skips muted kinds entirely", async () => {
    const out = await dispatch({ ...n, kind: "muted_kind" }, prefs, {}, { now: winter(12), channels: [fakeChannel("email")] });
    expect(out).toMatchObject({ skipped: "muted", inApp: false });
  });

  it("collects expired push endpoints and survives channel exceptions", async () => {
    const push = fakeChannel("push", [{ ok: false, reason: "expired", expired: true } as never, { ok: true } as never]);
    const boom: NotificationChannel = { name: "email", send: async () => { throw new Error("smtp down"); } };
    const out = await dispatch(
      n,
      prefs,
      { pushSubscriptions: [{ endpoint: "https://p/1", p256dh: "k", auth: "a" }, { endpoint: "https://p/2", p256dh: "k", auth: "a" }] },
      { now: winter(12), channels: [boom, push] },
    );
    expect(out.expiredPushEndpoints).toEqual(["https://p/1"]);
    expect(out.sent.find((s) => s.channel === "email")!.results[0]).toMatchObject({ ok: false });
  });
});

describe("sendPush", () => {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "k", auth: "a" };
  it("sends a small json payload", async () => {
    const send = vi.fn(async () => ({}));
    expect(await sendPush(sub, n, { send })).toEqual({ ok: true });
    const payload = JSON.parse((send.mock.calls[0] as unknown as [unknown, string])[1]);
    expect(payload).toEqual({ title: n.title, body: n.body, url: "/claims/1", tag: "claim_deadline" });
  });
  it("returns expired for 404 and 410", async () => {
    for (const statusCode of [404, 410]) {
      const send = vi.fn(async () => { throw Object.assign(new Error("gone"), { statusCode }); });
      expect(await sendPush(sub, n, { send })).toMatchObject({ ok: false, expired: true });
    }
  });
  it("does not mark other failures expired, and reports not_configured without VAPID", async () => {
    const send = vi.fn(async () => { throw Object.assign(new Error("x"), { statusCode: 500 }); });
    expect(await sendPush(sub, n, { send })).toEqual({ ok: false, reason: "push_500" });
    expect(await sendPush(sub, n)).toEqual({ ok: false, reason: "not_configured" });
  });
});

describe("email template", () => {
  it("is RTL Hebrew with a plain-text twin and escapes content", () => {
    const m = renderNotificationEmail({ ...n, body: "<script>alert(1)</script> & עוד" }, { baseUrl: "https://app.example" });
    expect(m.html).toContain('dir="rtl"');
    expect(m.html).toContain('lang="he"');
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.html).toContain("https://app.example/claims/1");
    expect(m.text).toContain("https://app.example/claims/1");
  });
  it("never renders red and refuses non-relative links", () => {
    const m = renderNotificationEmail({ ...n, severity: "attention", url: "//evil.example" }, { baseUrl: "https://app.example" });
    expect(m.html).not.toContain("evil.example");
    expect(m.html!.toLowerCase()).not.toMatch(/#(e53e3e|f00|ff0000|c53030)/);
    expect(m.html).toContain("#b7791f");
  });
  it("sendEmail returns ok:false (no throw, no address leak) on failure", async () => {
    const r = await sendEmail("secret@x.y", n, { send: async () => { throw new Error("550 secret@x.y rejected"); } });
    expect(r).toEqual({ ok: false, reason: "email_failed" });
  });
});
