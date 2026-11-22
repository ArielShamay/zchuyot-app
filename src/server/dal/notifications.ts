import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db, defined, first, pageOf, schema, type Page, type TenantContext } from "./_shared";

const N = schema.notifications;
const NP = schema.notificationPrefs;
const PS = schema.pushSubscriptions;

export type NotificationRow = typeof N.$inferSelect;
export type NotificationInput = { kind: string; title: string; body?: string; link?: string | null; dedupeKey: string; deliveredChannels?: string[] };

/** Notifications of the calling user inside the household. */
export async function listNotifications(ctx: TenantContext, f: Page & { unreadOnly?: boolean } = {}) {
  const conds = [eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId)];
  if (f.unreadOnly) conds.push(isNull(N.readAt));
  const { limit, offset } = pageOf(f, 50);
  return db.select().from(N).where(and(...conds)).orderBy(desc(N.createdAt)).limit(limit).offset(offset);
}

export async function countUnreadNotifications(ctx: TenantContext): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(N)
    .where(and(eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId), isNull(N.readAt)));
  return r.n;
}

/**
 * Creates a notification for ctx.userId. Idempotent per (household, user, dedupeKey): returns null when it already exists.
 * (Used by the job runner with a per-recipient context; allowed for every role because it targets the caller only.)
 */
export async function createNotification(ctx: TenantContext, input: NotificationInput): Promise<NotificationRow | null> {
  const rows = await db
    .insert(N)
    .values({
      householdId: ctx.householdId,
      userId: ctx.userId,
      kind: input.kind,
      title: input.title,
      body: input.body ?? "",
      link: input.link ?? null,
      dedupeKey: input.dedupeKey,
      deliveredChannels: input.deliveredChannels ?? ["in_app"],
    })
    .onConflictDoNothing({ target: [N.householdId, N.userId, N.dedupeKey] })
    .returning();
  return rows[0] ?? null;
}

export async function markNotificationRead(ctx: TenantContext, id: string, now: Date = new Date()) {
  const [row] = await db
    .update(N)
    .set({ readAt: now })
    .where(and(eq(N.id, id), eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId)))
    .returning();
  return first(row ? [row] : [], "ההתראה");
}

export async function markAllNotificationsRead(ctx: TenantContext, now: Date = new Date()): Promise<number> {
  const rows = await db
    .update(N)
    .set({ readAt: now })
    .where(and(eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId), isNull(N.readAt)))
    .returning({ id: N.id });
  return rows.length;
}

// ---------------- preferences ----------------

export type NotificationPrefsInput = Partial<Pick<typeof NP.$inferInsert, "channels" | "quietHoursStart" | "quietHoursEnd" | "weeklyDigestDay" | "submissionDay" | "mutedKinds">>;

export const DEFAULT_NOTIFICATION_PREFS = {
  channels: ["in_app"],
  quietHoursStart: "21:00:00",
  quietHoursEnd: "08:00:00",
  weeklyDigestDay: 0,
  submissionDay: 23,
  mutedKinds: [] as string[],
};

/** Returns stored prefs or the defaults (never null). */
export async function getNotificationPrefs(ctx: TenantContext) {
  const rows = await db.select().from(NP).where(and(eq(NP.householdId, ctx.householdId), eq(NP.userId, ctx.userId))).limit(1);
  return rows[0] ?? { ...DEFAULT_NOTIFICATION_PREFS, householdId: ctx.householdId, userId: ctx.userId, id: null as string | null };
}

/** Prefs belong to the caller, so every role (including helper_view) may change their own. */
export async function upsertNotificationPrefs(ctx: TenantContext, input: NotificationPrefsInput) {
  const values = defined(input);
  const [row] = await db
    .insert(NP)
    .values({ ...values, householdId: ctx.householdId, userId: ctx.userId })
    .onConflictDoUpdate({ target: [NP.householdId, NP.userId], set: { ...values, updatedAt: new Date() } })
    .returning();
  return row;
}

// ---------------- push subscriptions (per user) ----------------

export async function listPushSubscriptions(ctx: TenantContext) {
  return db.select().from(PS).where(eq(PS.userId, ctx.userId));
}

export async function addPushSubscription(ctx: TenantContext, input: { endpoint: string; p256dh: string; auth: string; userAgent?: string | null }) {
  const [row] = await db
    .insert(PS)
    .values({ userId: ctx.userId, ...input })
    .onConflictDoUpdate({ target: PS.endpoint, set: { p256dh: input.p256dh, auth: input.auth, userAgent: input.userAgent ?? null }, setWhere: eq(PS.userId, ctx.userId) })
    .returning();
  // endpoint already registered by a different user: never take it over
  return first(row ? [row] : [], "המכשיר");
}

export async function removePushSubscription(ctx: TenantContext, endpoint: string): Promise<void> {
  await db.delete(PS).where(and(eq(PS.endpoint, endpoint), eq(PS.userId, ctx.userId)));
}

/** Caller's recent notifications (since `since`), used to deliver / re-deliver outbound channels. */
export async function listNotificationsSince(ctx: TenantContext, since: Date) {
  return db.select().from(N).where(and(eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId), gte(N.createdAt, since))).orderBy(desc(N.createdAt));
}

/** Records the channels a notification has been delivered through (union with what was recorded before). */
export async function markNotificationDelivered(ctx: TenantContext, id: string, channels: string[]) {
  const [cur] = await db.select({ c: N.deliveredChannels }).from(N).where(and(eq(N.id, id), eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId))).limit(1);
  if (!cur) return;
  await db
    .update(N)
    .set({ deliveredChannels: [...new Set([...cur.c, ...channels])] })
    .where(and(eq(N.id, id), eq(N.householdId, ctx.householdId), eq(N.userId, ctx.userId)));
}
