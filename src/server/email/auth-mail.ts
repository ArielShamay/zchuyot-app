import { sendMail, type MailMessage } from "./index";

/**
 * Sends an auth email (OTP / reset link) and resolves only once the SMTP send finished.
 *
 * On Vercel the function is frozen right after the response, so a fire-and-forget send is suspended or lost. Auth
 * callbacks therefore always `await` this. Failures are logged WITHOUT the recipient, OTP or token (SMTP errors can
 * contain the address) and never escape as an unhandled rejection.
 *
 * - `rethrow: false` (reset password): swallow, so the response never reveals whether the account exists.
 * - `rethrow: true` (OTP): the caller gets a generic failure instead of silently waiting for a code that never comes.
 */
export async function sendAuthMail(msg: MailMessage, opts: { label: string; rethrow?: boolean }): Promise<void> {
  try {
    await sendMail(msg);
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "unknown";
    console.error(`[auth-mail] ${opts.label} send failed (code: ${code})`);
    if (opts.rethrow) throw new Error("AUTH_MAIL_SEND_FAILED");
  }
}
