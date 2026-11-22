import { emailChannel } from "./email";
import { pushChannel } from "./push";
import { isQuietHours, nextQuietEnd, NOTIFY_TIMEZONE } from "./quiet-hours";
import type { ChannelResult, DispatchPrefs, NotificationChannel, NotificationPayload, Recipient } from "./types";

export type DispatchOutcome = {
  /** "muted": kind is muted by the user - create nothing. */
  skipped?: "muted";
  /** Whether the caller should create the in-app row. Always true unless muted (in-app is DB-level and silent). */
  inApp: boolean;
  /** Channels actually attempted now, with per-send results. */
  sent: { channel: "email" | "push"; results: ChannelResult[] }[];
  /** Outbound channels postponed because of quiet hours; re-run dispatch at/after `until` for these channels. */
  deferred?: { channels: ("email" | "push")[]; until: Date };
  /** Push endpoints the push service reported gone (404/410): delete these rows. */
  expiredPushEndpoints: string[];
};

export type DispatchOptions = {
  now?: Date;
  timezone?: string;
  /** Override adapters (tests / future channels). */
  channels?: NotificationChannel[];
};

/**
 * Deliver one notification according to the user's prefs.
 * - Muted kind -> nothing at all.
 * - in_app: caller persists it (DB-level); dispatch only reports `inApp: true`. Never delayed.
 * - email / push: only if listed in prefs.channels; during quiet hours (Asia/Jerusalem by default) they are
 *   NOT sent but reported in `deferred` with the instant the quiet window ends. Calm by default: no urgency bypass.
 * Never throws for channel failures.
 */
export async function dispatch(
  notification: NotificationPayload,
  prefs: DispatchPrefs,
  recipient: Recipient,
  opts: DispatchOptions = {},
): Promise<DispatchOutcome> {
  const out: DispatchOutcome = { inApp: true, sent: [], expiredPushEndpoints: [] };
  if (prefs.mutedKinds?.includes(notification.kind)) return { ...out, inApp: false, skipped: "muted" };

  const adapters = opts.channels ?? [emailChannel, pushChannel];
  const wanted = adapters.filter((c) => prefs.channels.includes(c.name));
  if (wanted.length === 0) return out;

  const now = opts.now ?? new Date();
  const tz = opts.timezone ?? NOTIFY_TIMEZONE;
  if (isQuietHours(now, prefs.quietHoursStart, prefs.quietHoursEnd, tz)) {
    out.deferred = { channels: wanted.map((c) => c.name), until: nextQuietEnd(now, prefs.quietHoursEnd, tz) };
    return out;
  }

  for (const channel of wanted) {
    let results: ChannelResult[];
    try {
      results = await channel.send(notification, recipient);
    } catch {
      results = [{ ok: false, reason: "channel_error" }];
    }
    out.sent.push({ channel: channel.name, results });
  }
  if (recipient.pushSubscriptions) {
    const push = out.sent.find((s) => s.channel === "push");
    push?.results.forEach((r, i) => {
      if (!r.ok && r.expired) {
        const ep = recipient.pushSubscriptions![i]?.endpoint;
        if (ep) out.expiredPushEndpoints.push(ep);
      }
    });
  }
  return out;
}
