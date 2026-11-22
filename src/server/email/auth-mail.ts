import { after } from "next/server";
import { sendMail, type MailMessage } from "./index";

/**
 * Queues an auth email (OTP / reset link) to be sent AFTER the response, without blocking it.
 *
 * Why not await inline: the SMTP round trip would make the response slower for existing accounts than for unknown ones
 * (a timing side channel). Why not a bare `void`: on Vercel the function is frozen once the response is sent, so the send
 * would be delayed or lost. Next's `after()` is backed by Vercel's `waitUntil`, which keeps the function alive until the
 * promise settles.
 *
 * Outside a Next request scope (local scripts, tests) `after()` throws; we then fall back to a plain promise, which is fine
 * on a long-lived server.
 *
 * Failures are ALWAYS logged and swallowed (no error oracle, same status and timing for every account), and the log never
 * contains the address, OTP or token (SMTP errors can include them).
 */
export function sendAuthMail(msg: MailMessage, opts: { label: string }): void {
  const task = async () => {
    try {
      await sendMail(msg);
    } catch (e) {
      const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "unknown";
      console.error(`[auth-mail] ${opts.label} send failed (code: ${code})`);
    }
  };
  try {
    after(task);
  } catch {
    void task();
  }
}
