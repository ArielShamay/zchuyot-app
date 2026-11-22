import { env } from "@/env";
import { isAllowedPushEndpoint } from "./push-endpoint";
import type { ChannelResult, NotificationChannel, NotificationPayload, PushSubscriptionRecord, Recipient } from "./types";

type SendFn = (
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: { TTL: number; urgency: "low" | "normal" | "high" },
) => Promise<unknown>;

let configured = false;

async function defaultSender(): Promise<SendFn | null> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  const webpush = await import("web-push");
  if (!configured) {
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    configured = true;
  }
  return (sub, payload, options) => webpush.sendNotification(sub, payload, options);
}

export function isPushConfigured(): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

/** Payload shape consumed by the service worker's `push` handler (src/sw.ts): {title, body, url, tag}. */
export function pushPayload(n: NotificationPayload): string {
  // Kept tiny (push services cap ~4KB) and free of personal data beyond what the notification already shows.
  return JSON.stringify({ title: n.title, body: n.body, url: n.url ?? "/", tag: n.kind });
}

/**
 * Send one web-push. 404/410 from the push service mean the subscription is gone:
 * returns `{ ok:false, expired:true }` so the caller can delete the row.
 */
export async function sendPush(
  sub: PushSubscriptionRecord,
  n: NotificationPayload,
  opts: { send?: SendFn | null } = {},
): Promise<ChannelResult> {
  if (!isAllowedPushEndpoint(sub.endpoint)) return { ok: false, reason: "invalid_endpoint", expired: true };
  const send = opts.send === undefined ? await defaultSender() : opts.send;
  if (!send) return { ok: false, reason: "not_configured" };
  try {
    await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, pushPayload(n), {
      TTL: 60 * 60 * 24,
      urgency: "normal",
    });
    return { ok: true };
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return { ok: false, reason: "expired", expired: true };
    return { ok: false, reason: status ? `push_${status}` : "push_failed" };
  }
}

export const pushChannel: NotificationChannel = {
  name: "push",
  async send(n, r: Recipient) {
    const subs = r.pushSubscriptions ?? [];
    if (subs.length === 0) return [{ ok: false, reason: "no_subscription" }];
    return Promise.all(subs.map((s) => sendPush(s, n)));
  },
};
