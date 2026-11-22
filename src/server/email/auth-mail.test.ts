import { afterEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn();
vi.mock("./index", () => ({ sendMail: (m: unknown) => sendMail(m) }));

import { sendAuthMail } from "./auth-mail";

const msg = { to: "secret-user@example.com", subject: "s", text: "code 123456 token-abc" };

afterEach(() => {
  sendMail.mockReset();
  vi.restoreAllMocks();
});

describe("sendAuthMail", () => {
  it("does not resolve until the send has finished (awaited, not fire-and-forget)", async () => {
    let finish!: () => void;
    sendMail.mockReturnValue(new Promise<void>((r) => (finish = r)));
    let done = false;
    const p = sendAuthMail(msg, { label: "t" }).then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(false);
    finish();
    await p;
    expect(done).toBe(true);
    expect(sendMail).toHaveBeenCalledWith(msg);
  });

  it("swallows failures by default and logs without address, OTP or token", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValue(Object.assign(new Error("rcpt secret-user@example.com 123456 token-abc"), { code: "ECONNECTION" }));
    await expect(sendAuthMail(msg, { label: "reset-password" })).resolves.toBeUndefined();
    const logged = JSON.stringify(err.mock.calls);
    expect(logged).toContain("reset-password");
    expect(logged).toContain("ECONNECTION");
    expect(logged).not.toMatch(/secret-user|123456|token-abc/);
  });

  it("rethrows a generic error when asked (OTP)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValue(new Error("boom secret-user@example.com"));
    await expect(sendAuthMail(msg, { label: "otp", rethrow: true })).rejects.toThrow("AUTH_MAIL_SEND_FAILED");
  });
});
