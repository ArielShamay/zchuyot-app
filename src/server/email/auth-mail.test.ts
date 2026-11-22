import { afterEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
const afterMock = vi.fn();
vi.mock("./index", () => ({ sendMail: (m: unknown) => sendMail(m) }));
const waitUntilMock = vi.fn();
vi.mock("@vercel/functions", () => ({ waitUntil: (p: unknown) => waitUntilMock(p) }));
vi.mock("next/server", () => ({ after: (fn: unknown) => afterMock(fn) }));

import { sendAuthMail } from "./auth-mail";

const msg = { to: "secret-user@example.com", subject: "s", text: "code 123456 token-abc" };

afterEach(() => {
  sendMail.mockReset();
  afterMock.mockReset();
  waitUntilMock.mockReset();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendAuthMail", () => {
  it("returns immediately and schedules the send through after()/waitUntil", async () => {
    sendMail.mockResolvedValue(undefined);
    afterMock.mockImplementation(() => {});
    expect(sendAuthMail(msg, { label: "t" })).toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled(); // nothing sent inline: no timing side channel
    expect(afterMock).toHaveBeenCalledTimes(1);
    await afterMock.mock.calls[0][0]();
    expect(sendMail).toHaveBeenCalledWith(msg);
  });

  it("logs failures without address, OTP or token and never rejects or throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValue(Object.assign(new Error("rcpt secret-user@example.com 123456 token-abc"), { code: "ECONNECTION" }));
    afterMock.mockImplementation(() => {});
    expect(() => sendAuthMail(msg, { label: "otp:sign-in" })).not.toThrow();
    await expect(afterMock.mock.calls[0][0]()).resolves.toBeUndefined();
    const logged = JSON.stringify(err.mock.calls);
    expect(logged).toContain("otp:sign-in");
    expect(logged).toContain("ECONNECTION");
    expect(logged).not.toMatch(/secret-user|123456|token-abc/);
  });

  it("outside a request scope falls back to a fire-and-forget promise with no unhandled rejection", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    afterMock.mockImplementation(() => {
      throw new Error("after was called outside a request scope");
    });
    sendMail.mockRejectedValue(new Error("boom"));
    expect(() => sendAuthMail(msg, { label: "reset-password" })).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(sendMail).toHaveBeenCalledWith(msg);
    expect(JSON.stringify(err.mock.calls)).toContain("reset-password");
  });

  it("logs scheduling path and delivery summary without sensitive data", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    sendMail.mockResolvedValue({ messageId: "<abc@mx>", accepted: ["secret-user@example.com"], rejected: [] });
    afterMock.mockImplementation(() => {});
    sendAuthMail(msg, { label: "reset-password" });
    await afterMock.mock.calls[0][0]();
    const logged = log.mock.calls.map((c) => c.join(" "));
    expect(logged).toContain("[auth-mail] reset-password scheduled via after");
    expect(logged).toContain("[auth-mail] reset-password sent (messageId: <abc@mx>, accepted: 1, rejected: 0)");
    expect(logged.join()).not.toMatch(/secret-user|123456|token-abc/);
  });

  it("logs 'scheduled via fallback' when after() throws", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    afterMock.mockImplementation(() => {
      throw new Error("outside scope");
    });
    sendMail.mockResolvedValue(undefined);
    sendAuthMail(msg, { label: "x" });
    await new Promise((r) => setTimeout(r, 0));
    expect(log.mock.calls.map((c) => c.join(" "))).toContain("[auth-mail] x scheduled via fallback");
  });

  it("on Vercel uses waitUntil with the send promise and not after()", async () => {
    vi.stubEnv("VERCEL", "1");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    sendMail.mockResolvedValue({ messageId: "m", accepted: ["a"], rejected: ["b"] });
    sendAuthMail(msg, { label: "v" });
    expect(afterMock).not.toHaveBeenCalled();
    expect(waitUntilMock).toHaveBeenCalledTimes(1);
    await waitUntilMock.mock.calls[0][0];
    expect(sendMail).toHaveBeenCalledTimes(1);
    const logged = log.mock.calls.map((c) => c.join(" "));
    expect(logged).toContain("[auth-mail] v scheduled via waitUntil");
    expect(logged).toContain("[auth-mail] v sent (messageId: m, accepted: 1, rejected: 1)");
  });
});
