import fs from "node:fs";
import path from "node:path";
import { APP_NAME } from "@/config/app";

export type MailMessage = { to: string; subject: string; text: string; html?: string };

/**
 * Email sender abstraction.
 * - dev/test: logs to the server console AND appends to ./data/dev-mail.log (console only on Vercel)
 * - production: SMTP via nodemailer (SMTP_* env vars)
 * Await it in handlers/cron (serverless freezes after the response). Auth callbacks use `sendAuthMail` (after-response, no timing/error oracle).
 */
export type MailResult = { messageId?: string; accepted: unknown[]; rejected: unknown[] };

export async function sendMail(msg: MailMessage): Promise<MailResult | void> {
  if (process.env.NODE_ENV === "production") {
    return sendSmtp(msg);
  }
  const entry = [
    "=".repeat(60),
    `[dev-mail] ${new Date().toISOString()}`,
    `To: ${msg.to}`,
    `Subject: ${msg.subject}`,
    "",
    msg.text,
    "",
  ].join("\n");
  console.log(entry);
  // Serverless (Vercel preview/dev envs): read-only, ephemeral filesystem, so the console is the only sink.
  if (process.env.VERCEL) return;
  try {
    const file = path.resolve(process.cwd(), "data", "dev-mail.log");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, entry + "\n", "utf8");
  } catch (e) {
    console.error("[dev-mail] failed to write log file", e);
  }
}

async function sendSmtp(msg: MailMessage): Promise<MailResult> {
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is not configured");
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT ?? 587) === 465,
    // Bounded so a stuck SMTP connection can't hold the function until its timeout.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  const info = await transport.sendMail({
    from: process.env.SMTP_FROM ?? `${APP_NAME} <no-reply@zchuyot.local>`,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
  return info;
}
