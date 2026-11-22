import { index, integer, jsonb, pgTable, text, time, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { householdCol, idCol, timestamps } from "./columns";
import { membershipRoleEnum } from "./enums";
import { households } from "./households";

export const notifications = pgTable(
  "notifications",
  {
    id: idCol(),
    householdId: householdCol(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    link: text("link"),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    readAt: timestamp("read_at"),
    deliveredChannels: text("delivered_channels").array().notNull().default([]),
  },
  (t) => [
    uniqueIndex("notifications_user_dedupe_uq").on(t.householdId, t.userId, t.dedupeKey),
    index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt),
  ],
);

export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    id: idCol(),
    householdId: householdCol(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    channels: text("channels").array().notNull().default(["in_app"]),
    quietHoursStart: time("quiet_hours_start").notNull().default("21:00"),
    quietHoursEnd: time("quiet_hours_end").notNull().default("08:00"),
    /** 0 = Sunday ... 6 = Saturday */
    weeklyDigestDay: integer("weekly_digest_day").notNull().default(0),
    submissionDay: integer("submission_day").notNull().default(23),
    mutedKinds: text("muted_kinds").array().notNull().default([]),
    ...timestamps(),
  },
  (t) => [uniqueIndex("notification_prefs_user_household_uq").on(t.householdId, t.userId)],
);

/** Device-level (per user, not per household). DAL filters by userId. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: idCol(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_uq").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId),
  ],
);

export const householdInvitations = pgTable(
  "household_invitations",
  {
    id: idCol(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: membershipRoleEnum("role").notNull().default("helper_view"),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    acceptedAt: timestamp("accepted_at"),
    invitedBy: text("invited_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("household_invitations_token_uq").on(t.tokenHash),
    index("household_invitations_household_idx").on(t.householdId),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: idCol(),
    householdId: householdCol(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before").$type<unknown>(),
    after: jsonb("after").$type<unknown>(),
    at: timestamp("at").notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_household_idx").on(t.householdId, t.at),
    index("audit_log_entity_idx").on(t.householdId, t.entityType, t.entityId),
  ],
);

/** Platform-level (non-tenant) audit trail of admin / content-editor actions. Read by admins only. */
export const platformAuditLog = pgTable(
  "platform_audit_log",
  {
    id: idCol(),
    /** Plain text (no FK): the trail must survive user deletion; "system" for automated runs. */
    actorUserId: text("actor_user_id").notNull(),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    details: jsonb("details").$type<{ before?: unknown; after?: unknown } & Record<string, unknown>>(),
    at: timestamp("at").notNull().defaultNow(),
  },
  (t) => [
    index("platform_audit_entity_idx").on(t.entityType, t.entityId, t.at),
    index("platform_audit_at_idx").on(t.at),
  ],
);
