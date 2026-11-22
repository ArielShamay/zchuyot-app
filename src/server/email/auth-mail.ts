import { after } from "next/server";
import { waitUntil } from "@vercel/functions";
import { sendMail, type MailMessage } from "./index";

/**
 * Queues an auth email (OTP / reset link) to be sent AFTER the response, without blocking it.
 *
 * Why not await inline: the SMTP round trip would make the response slower for existing accounts than for unknown ones
 * (a timing side channel). Why not a bare `void`: on Vercel the function is frozen once the response is sent, so the send
 * would be delayed or lost. Next's `after()` is backed by Vercel's `waitUntil`, which keeps the function alive until the
 * promise settles.
 *
 * On Vercel we use `@vercel/functions` `waitUntil` directly. Otherwise, outside a Next request scope (local scripts, tests) `after()` throws; we then fall back to a plain promise, which is fine
 * on a long-lived server.
 *
 * Failures are ALWAYS logged and swallowed (no error oracle, same status and timing for every account), and the log never
 * contains the address, OTP or token (SMTP errors can include them).
 */
export function sendAuthMail(msg: MailMessage, opts: { label: string }): void {
  const task = async () => {
    try {
      const info = await sendMail(msg);
      if (info) {
        console.log(
          `[auth-mail] ${opts.label} sent (messageId: ${info.messageId ?? "none"}, accepted: ${info.accepted?.length ?? 0}, rejected: ${info.rejected?.length ?? 0})`,
        );
      } else {
        console.log(`[auth-mail] ${opts.label} sent (dev transport)`);
      }
    } catch (e) {
      const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "unknown";
      console.error(`[auth-mail] ${opts.label} send failed (code: ${code})`);
    }
  };
  // On Vercel, `waitUntil` is the reliable primitive: it works anywhere during an invocation, including inside the Better Auth
  // catch-all handler, whereas `after()` depends on Next's request-scope AsyncLocalStorage being intact there.
  if (process.env.VERCEL) {
    const promise = task(); // never rejects; started once, so a waitUntil failure must not re-run it
    try {
      waitUntil(promise);
      console.log(`[auth-mail] ${opts.label} scheduled via waitUntil`);
    } catch {
      console.log(`[auth-mail] ${opts.label} scheduled via fallback`);
    }
    return;
  }
  try {
    after(task);
    console.log(`[auth-mail] ${opts.label} scheduled via after`);
  } catch {
    console.log(`[auth-mail] ${opts.label} scheduled via fallback`);
    void task();
  }
}
