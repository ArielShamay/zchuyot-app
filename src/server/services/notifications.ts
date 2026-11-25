import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  addDays,
  addMonths,
  detectMissingGrants,
  grantExpectations,
  matchOne,
  monthKey,
  notificationRules,
  todayIso,
  yearOf,
  type NotificationCandidate,
  type NotificationRulesState,
} from "@/lib/engines";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { getApprovalUsage } from "@/server/dal/providers";
import { listClaims } from "@/server/dal/claims";
import { getCapUtilization } from "@/server/dal/dashboard";
import { listExpenses, listProviderExpenseMonths } from "@/server/dal/expenses";
import { listHouseholdEntitlements } from "@/server/dal/household-entitlements";
import { createNotification, getNotificationPrefs, listNotificationsSince, listPushSubscriptions, markNotificationDelivered, removePushSubscription, type NotificationRow } from "@/server/dal/notifications";
import { listMembers } from "@/server/dal/household-members";
import { dispatch } from "@/server/notify";
import { listProviders } from "@/server/dal/providers";
import { loadCatalogForEngines } from "@/server/dal/catalog";
import { loadEngineInputs, loadUsageCodes } from "./eligibility";

/** Gathers everything notificationRules() needs for one household. Pure inputs only: all dates are relative to `now`. */
export async function buildNotificationState(ctx: TenantContext, now: Date, submissionDay = 23): Promise<NotificationRulesState> {
  const today = todayIso(now);
  const month = monthKey(today);
  const year = yearOf(today);
  const sinceMonths = `${monthKey(addMonths(`${month}-01`, -5))}-01`;

  const [providers, expenseMonths, pending, claims, approvals, caps, hhEnts, catalog, usage, inputs, openTasks] = await Promise.all([
    listProviders(ctx),
    listProviderExpenseMonths(ctx, sinceMonths),
    listExpenses(ctx, { status: "pending_submission", limit: 1000 }),
    listClaims(ctx, { limit: 1000 }),
    db.select().from(schema.approvals).where(eq(schema.approvals.householdId, ctx.householdId)),
    getCapUtilization(ctx, year),
    listHouseholdEntitlements(ctx),
    loadCatalogForEngines(),
    loadUsageCodes(ctx),
    loadEngineInputs(ctx),
    db
      .select({ id: schema.tasks.id, title: schema.tasks.title, dueOn: schema.tasks.dueOn, status: schema.tasks.status })
      .from(schema.tasks)
      .where(and(eq(schema.tasks.householdId, ctx.householdId), eq(schema.tasks.source, "manual"), lte(schema.tasks.dueOn, today))),
  ]);
  const providerName = new Map(providers.map((p) => [p.id, p.name]));

  // pending baskets (provider + month), including expenses that already sit in a draft claim
  const baskets = new Map<string, NotificationRulesState["pendingBaskets"][number]>();
  for (const e of pending) {
    const key = `${e.providerId}|${e.serviceDate.slice(0, 7)}`;
    const b = baskets.get(key) ?? { providerId: e.providerId, providerName: providerName.get(e.providerId) ?? "", month: e.serviceDate.slice(0, 7), expenseCount: 0, expectedAgorot: 0 as number | null };
    b.expenseCount += 1;
    b.expectedAgorot = b.expectedAgorot === null || e.expectedRefundAgorot === null ? null : b.expectedAgorot + e.expectedRefundAgorot;
    baskets.set(key, b);
  }

  // last payment date per claim
  const claimIds = claims.map((c) => c.id);
  const lastPay = claimIds.length
    ? await db
        .select({ claimId: schema.paymentAllocations.claimId, last: sql<string>`max(${schema.payments.receivedOn})` })
        .from(schema.paymentAllocations)
        .innerJoin(schema.payments, eq(schema.payments.id, schema.paymentAllocations.paymentId))
        .where(and(eq(schema.paymentAllocations.householdId, ctx.householdId), inArray(schema.paymentAllocations.claimId, claimIds)))
        .groupBy(schema.paymentAllocations.claimId)
    : [];
  const lastPayBy = new Map(lastPay.map((r) => [r.claimId, String(r.last)]));

  const approvalState: NotificationRulesState["approvals"] = [];
  for (const a of approvals) {
    const u = await getApprovalUsage(ctx, a.id);
    const catEnt = catalog.find((c) => c.id === a.entitlementId);
    approvalState.push({
      id: a.id,
      providerId: a.providerId,
      labelHe: `${catEnt?.nameHe ?? "הטיפול"}${a.providerId ? ` אצל ${providerName.get(a.providerId) ?? ""}` : ""}`.trim(),
      validUntil: a.validUntil,
      quotaUnits: a.quotaUnits,
      usedUnits: u?.usedUnits ?? 0,
      status: a.status,
    });
  }

  // wallets
  const codeById = new Map(catalog.map((c) => [c.id, c]));
  const wallets = hhEnts
    .filter((h) => h.walletBalanceAgorot !== null && h.walletYear !== null)
    .map((h) => ({ entitlementCode: codeById.get(h.entitlementId)?.code ?? h.entitlementId, nameHe: codeById.get(h.entitlementId)?.nameHe ?? "הארנק השנתי", balanceAgorot: h.walletBalanceAgorot, year: h.walletYear as number }));

  // missing automatic grants for the last 3 payslip months that exist
  const months = [0, 1, 2].map((i) => monthKey(addMonths(`${month}-01`, -i)));
  const payslips = await db
    .select()
    .from(schema.payslips)
    .where(and(eq(schema.payslips.householdId, ctx.householdId), inArray(schema.payslips.month, months.map((m) => `${m}-01`))));
  const missingGrants: NotificationRulesState["missingGrants"] = [];
  for (const ps of payslips) {
    const m = monthKey(ps.month);
    const [lines, grantAllocs] = await Promise.all([
      db.select().from(schema.payslipLines).where(and(eq(schema.payslipLines.payslipId, ps.id), eq(schema.payslipLines.householdId, ctx.householdId))),
      db
        .select({ entitlementId: schema.paymentAllocations.entitlementId })
        .from(schema.paymentAllocations)
        .innerJoin(schema.payments, eq(schema.payments.id, schema.paymentAllocations.paymentId))
        .where(and(eq(schema.paymentAllocations.householdId, ctx.householdId), eq(schema.payments.payslipMonth, ps.month), sql`${schema.paymentAllocations.entitlementId} is not null`)),
    ]);
    const expected = grantExpectations(inputs.profile, inputs.family, catalog, m, { inUseCodes: usage.inUse, dismissedCodes: usage.dismissed });
    const allocs = grantAllocs.map((a) => ({ entitlementCode: codeById.get(a.entitlementId as string)?.code ?? "", month: m }));
    for (const g of detectMissingGrants(expected, lines.map((l) => ({ code: l.code, label: l.label, currentAgorot: l.currentAgorot })), allocs)) {
      missingGrants.push({ entitlementCode: g.entitlementCode, nameHe: g.nameHe, month: g.month, payslipCode: g.payslipCode });
    }
  }

  // relevant entitlements (not "not eligible") and recent rate changes
  const relevant = catalog.filter((e) => matchOne(e, { profile: inputs.profile, family: inputs.family, refDate: today, inUseCodes: usage.inUse, dismissedCodes: usage.dismissed }).status !== "not_eligible");
  const recentRates = await db
    .select({ code: schema.entitlements.code, nameHe: schema.entitlements.nameHe, validFrom: schema.entitlementRates.validFrom })
    .from(schema.entitlementRates)
    .innerJoin(schema.entitlements, eq(schema.entitlements.id, schema.entitlementRates.entitlementId))
    .where(and(gte(schema.entitlementRates.validFrom, addDays(today, -14)), eq(schema.entitlements.status, "published")));
  const recentRateChanges = recentRates.filter((r) => r.validFrom).map((r) => ({ entitlementCode: r.code, nameHe: r.nameHe, validFrom: r.validFrom as string }));

  return {
    submissionDay,
    providers: providers.map((p) => ({ id: p.id, name: p.name, isActive: p.isActive, expenseMonths: expenseMonths.get(p.id) ?? [] })),
    pendingBaskets: [...baskets.values()],
    claims: claims.map((c) => ({
      id: c.id,
      labelHe: [c.providerName, c.periodLabel].filter(Boolean).join(" ") || "ללא שם",
      status: c.status,
      submittedOn: c.submittedAt ? todayIso(c.submittedAt) : null,
      statusChangedOn: todayIso(c.statusChangedAt),
      receivedAgorot: c.receivedAgorot,
      lastPaymentOn: lastPayBy.get(c.id) ?? null,
      modReferenceNumber: c.modReferenceNumber,
    })),
    approvals: approvalState,
    caps: caps.map((c) => ({ key: c.key, labelHe: `${c.entitlementName} ל${c.memberName}`, capAgorot: c.capAgorot, usedAgorot: c.usedAgorot, year: c.year })),
    wallets,
    missingGrants,
    family: inputs.family,
    entitlements: relevant,
    recentRateChanges,
    // tasks the user created (automatic tasks already come from a notification); a snoozed task whose date arrived counts as open
    tasks: openTasks.filter((t) => t.status !== "done").map((t) => ({ id: t.id, title: t.title, dueOn: t.dueOn })),
  };
}

export type NotificationDeliveryHook = (created: { ctx: TenantContext; notification: NotificationRow }[]) => Promise<void> | void;
const hooks: NotificationDeliveryHook[] = [];
/** Extension point for the channel agent: called with every batch of newly created in-app notifications (email / push / SMS fan-out). */
export function registerNotificationDelivery(hook: NotificationDeliveryHook) {
  hooks.push(hook);
}

/** Candidates for the household as of `now` (no side effects). */
export async function evaluateNotificationRules(ctx: TenantContext, now: Date): Promise<NotificationCandidate[]> {
  const prefs = await getNotificationPrefs(ctx);
  return notificationRules(now, await buildNotificationState(ctx, now, prefs.submissionDay));
}

/**
 * Runs the 12 rules for one household and writes in-app notifications for every member (dedupe key makes it idempotent).
 * Returns candidates (for system tasks) and the notifications actually created.
 */
export async function runNotificationRulesForHousehold(householdId: string, now: Date): Promise<{ candidates: NotificationCandidate[]; created: number }> {
  const members = await db.select().from(schema.memberships).where(eq(schema.memberships.householdId, householdId));
  const owner = members.find((m) => m.role === "owner") ?? members[0];
  if (!owner) return { candidates: [], created: 0 };
  const ownerCtx: TenantContext = { userId: owner.userId, householdId, role: owner.role };
  const baseState = await buildNotificationState(ownerCtx, now, 23);
  const createdAll: { ctx: TenantContext; notification: NotificationRow }[] = [];
  let ownerCandidates: NotificationCandidate[] = [];
  for (const m of members) {
    if (m.expiresAt && m.expiresAt <= now) continue;
    const mctx: TenantContext = { userId: m.userId, householdId, role: m.role };
    const prefs = await getNotificationPrefs(mctx);
    const candidates = notificationRules(now, { ...baseState, submissionDay: prefs.submissionDay });
    if (m.userId === owner.userId) ownerCandidates = candidates;
    for (const c of candidates) {
      if (prefs.mutedKinds.includes(c.kind)) continue;
      const row = await createNotification(mctx, { kind: c.kind, title: c.titleHe, body: c.bodyHe, link: c.link, dedupeKey: c.dedupeKey, deliveredChannels: ["in_app"] });
      if (row) createdAll.push({ ctx: mctx, notification: row });
    }
    await deliverPendingNotifications(mctx, now);
  }
  if (createdAll.length > 0) for (const h of hooks) await h(createdAll);
  return { candidates: ownerCandidates, created: createdAll.length };
}

/**
 * Outbound delivery (email / push) for the user's notifications of the last 3 days that have not yet gone out on the
 * channels the user chose. Respects quiet hours (deferred sends are simply retried by the next job run), mutes, and removes
 * push subscriptions the push service reports as gone. In-app rows are always created regardless of channels.
 */
export async function deliverPendingNotifications(ctx: TenantContext, now: Date): Promise<number> {
  const prefs = await getNotificationPrefs(ctx);
  const wantedOutbound = prefs.channels.filter((c) => c === "email" || c === "push");
  if (wantedOutbound.length === 0) return 0;
  const [rows, members, subs] = await Promise.all([listNotificationsSince(ctx, new Date(now.getTime() - 3 * 86_400_000)), listMembers(ctx), listPushSubscriptions(ctx)]);
  const email = members.find((m) => m.userId === ctx.userId)?.email ?? null;
  let sent = 0;
  for (const n of rows) {
    if (n.readAt) continue;
    const pending = wantedOutbound.filter((c) => !n.deliveredChannels.includes(c));
    if (pending.length === 0) continue;
    const outcome = await dispatch(
      { kind: n.kind, title: n.title, body: n.body, url: n.link ?? undefined },
      { channels: pending, quietHoursStart: prefs.quietHoursStart, quietHoursEnd: prefs.quietHoursEnd, mutedKinds: prefs.mutedKinds },
      { email, pushSubscriptions: subs.map((s) => ({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })) },
      { now },
    );
    const ok = outcome.sent.filter((s) => s.results.some((r) => r.ok)).map((s) => s.channel);
    if (ok.length > 0) {
      await markNotificationDelivered(ctx, n.id, ok);
      sent += 1;
    }
    for (const ep of outcome.expiredPushEndpoints) await removePushSubscription(ctx, ep);
  }
  return sent;
}
