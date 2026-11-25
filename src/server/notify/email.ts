import { sendMail, type MailMessage } from "@/server/email";
import { APP_NAME } from "@/config/app";
import type { ChannelResult, NotificationChannel, NotificationPayload, Recipient } from "./types";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Absolute link for emails. Only app-relative paths are accepted (no open redirect through notification data). */
function absoluteUrl(baseUrl: string | undefined, url: string | undefined): string | null {
  if (!url || !baseUrl || !url.startsWith("/") || url.startsWith("//")) return null;
  return baseUrl.replace(/\/$/, "") + url;
}

/**
 * Calm Hebrew RTL email: system fonts, generous spacing, soft amber accent for "attention" (never red),
 * one clear button, plain-text twin. Inline styles only (email clients strip <style>).
 */
export function renderNotificationEmail(n: NotificationPayload, opts: { baseUrl?: string } = {}): Pick<MailMessage, "subject" | "text" | "html"> {
  const link = absoluteUrl(opts.baseUrl, n.url);
  const accent = n.severity === "attention" ? "#b7791f" : "#2b6cb0";
  const soft = n.severity === "attention" ? "#fffaf0" : "#f4f8fc";
  const subject = n.title;

  const text = [n.title, "", n.body, ...(link ? ["", `לפתיחה באפליקציה: ${link}`] : []), "", `קיבלת את המייל הזה מ״${APP_NAME}״. אפשר לשנות את ההתראות בהגדרות.`].join("\n");

  const button = link
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;min-height:48px;line-height:48px;padding:0 28px;background:${accent};color:#ffffff;text-decoration:none;border-radius:10px;font-size:17px">לפתיחה באפליקציה</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(n.title)}</title></head>
<body style="margin:0;padding:0;background:#f7f7f5;font-family:'Segoe UI',Arial,'Noto Sans Hebrew',sans-serif;color:#1f2933;direction:rtl;text-align:right">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#ffffff;border-radius:14px;padding:28px 24px;border-inline-start:5px solid ${accent};background-color:${soft}">
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.4;color:#1f2933">${escapeHtml(n.title)}</h1>
      <p style="margin:0;font-size:17px;line-height:1.7;color:#323f4b">${escapeHtml(n.body).replace(/\n/g, "<br>")}</p>
      ${button}
    </div>
    <p style="margin:16px 8px 0;font-size:14px;line-height:1.6;color:#52606d">קיבלת את המייל הזה מ״${escapeHtml(APP_NAME)}״. אפשר לשנות את ההתראות בהגדרות.</p>
  </div>
</body>
</html>`;
  return { subject, text, html };
}

/** Plain function form: send one notification email. Dev: logs; prod: SMTP (see src/server/email). */
export async function sendEmail(
  to: string,
  n: NotificationPayload,
  opts: { baseUrl?: string; send?: (m: MailMessage) => Promise<void> } = {},
): Promise<ChannelResult> {
  try {
    const mail = renderNotificationEmail(n, { baseUrl: opts.baseUrl ?? process.env.BETTER_AUTH_URL });
    await (opts.send ?? sendMail)({ to, ...mail });
    return { ok: true };
  } catch {
    // No error text: SMTP errors can contain the address.
    return { ok: false, reason: "email_failed" };
  }
}

export const emailChannel: NotificationChannel = {
  name: "email",
  async send(n, r: Recipient) {
    if (!r.email) return [{ ok: false, reason: "no_email" }];
    return [await sendEmail(r.email, n)];
  },
};
