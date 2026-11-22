import { afterEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
const afterMock = vi.fn();
vi.mock("./index", () => ({ sendMail: (m: unknown) => sendMail(m) }));
vi.mock("next/server", () => ({ after: (fn: unknown) => afterMock(fn) }));

import { sendAuthMail } from "./auth-mail";

const msg = { to: "secret-user@example.com", subject: "s", text: "code 123456 token-abc" };

afterEach(() => {
  sendMail.mockReset();
  afterMock.mockReset();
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
});
