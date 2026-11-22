export type ChannelName = "in_app" | "email" | "push";

/** What the rules engine hands to dispatch. Mirrors the `notifications` row loosely; no DB types leak in. */
export type NotificationPayload = {
  kind: string;
  title: string;
  body: string;
  /** App-relative link (e.g. "/claims/123"). Never include personal data in it. */
  url?: string;
  /** "attention" is rendered amber. There is deliberately no red severity. */
  severity?: "info" | "attention";
};

/** Subset of notification_prefs that dispatch needs. Times are "HH:MM" or "HH:MM:SS" (Postgres `time`). */
export type DispatchPrefs = {
  channels: readonly string[];
  quietHoursStart: string;
  quietHoursEnd: string;
  mutedKinds?: readonly string[];
};

export type PushSubscriptionRecord = { endpoint: string; p256dh: string; auth: string };

export type Recipient = {
  email?: string | null;
  pushSubscriptions?: readonly PushSubscriptionRecord[];
};

export type ChannelResult =
  | { ok: true }
  | { ok: false; reason: string; /** Push subscription is gone (404/410): delete it. */ expired?: boolean };

export interface NotificationChannel {
  readonly name: Exclude<ChannelName, "in_app">;
  send(notification: NotificationPayload, recipient: Recipient): Promise<ChannelResult[]>;
}
