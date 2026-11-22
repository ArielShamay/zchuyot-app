import { and, desc, eq, inArray } from "drizzle-orm";
import { assertWrite, audit, db, first, schema, type TenantContext } from "./_shared";
import { allocatedByClaim } from "./claims";
import { recomputeClaimTotals } from "./claim-totals";
import { conflict, invalid } from "./errors";
import { resolveSystemTasks } from "./tasks";

const C = schema.claims;
const CE = schema.claimExpenses;
const E = schema.expenses;
const EV = schema.claimStatusEvents;

/** Short human label of a claim, used in the "resubmitted from X" notes. */
function labelOf(c: { periodLabel: string | null }, providerName: string | null): string {
  return [providerName ?? "בקשה להחזר", c.periodLabel].filter(Boolean).join(" · ");
}

/**
 * "Resubmit": for a rejected claim, or a closed claim that received less than expected, creates a NEW draft claim
 * that takes over the same receipts. The receipts move out of the old claim and go back to "pending_submission"
 * (so the annual caps / quotas count them again). Both claims get an event ("הוגשה מחדש מבקשה X" / "הוגשה מחדש
 * בבקשה חדשה") and the audit row (action "resubmit") keeps the id link used by getResubmissionLinks.
 */
export async function resubmitClaim(ctx: TenantContext, claimId: string, now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ claim: C, providerName: schema.providers.name })
      .from(C)
      .leftJoin(schema.providers, eq(schema.providers.id, C.providerId))
      .where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId)))
      .limit(1)
      .for("update", { of: C });
    const { claim: old, providerName } = first(rows, "הבקשה");
    if (old.status !== "rejected" && old.status !== "closed") throw conflict("אפשר להגיש מחדש רק בקשה שנדחתה או שנסגרה עם פער.");
    if (old.status === "closed") {
      const received = (await allocatedByClaim(tx, ctx.householdId, [claimId])).get(claimId) ?? 0;
      if (received >= (old.expectedAgorot ?? old.requestedAgorot)) throw conflict("הבקשה נסגרה בלי פער, ולכן אין מה להגיש מחדש.");
    }
    const links = await tx.select({ expenseId: CE.expenseId }).from(CE).where(and(eq(CE.claimId, claimId), eq(CE.householdId, ctx.householdId)));
    if (links.length === 0) throw invalid("אין קבלות בבקשה הזו, ולכן אין מה להגיש מחדש.");
    const expenseIds = links.map((l) => l.expenseId);

    const [fresh] = await tx
      .insert(C)
      .values({
        householdId: ctx.householdId,
        providerId: old.providerId,
        entitlementId: old.entitlementId,
        periodLabel: old.periodLabel,
        status: "draft",
        statusChangedAt: now,
      })
      .returning();
    await tx.update(CE).set({ claimId: fresh.id }).where(and(eq(CE.claimId, claimId), eq(CE.householdId, ctx.householdId), inArray(CE.expenseId, expenseIds)));
    await tx
      .update(E)
      .set({ status: "pending_submission", updatedAt: now })
      .where(and(eq(E.householdId, ctx.householdId), inArray(E.id, expenseIds), inArray(E.status, ["in_claim", "rejected"])));
    await recomputeClaimTotals(tx, ctx.householdId, claimId);
    await recomputeClaimTotals(tx, ctx.householdId, fresh.id);
    // The appeal / balance reminders belong to the claim that is being replaced.
    await resolveSystemTasks(ctx, `claim:${claimId}:`, tx, now);

    const oldLabel = labelOf(old, providerName);
    await tx.insert(EV).values([
      { householdId: ctx.householdId, claimId: fresh.id, fromStatus: null, toStatus: "draft", at: now, actorUserId: ctx.userId, note: `הוגשה מחדש מבקשה ${oldLabel}` },
      { householdId: ctx.householdId, claimId, fromStatus: old.status, toStatus: old.status, at: now, actorUserId: ctx.userId, note: "הוגשה מחדש בבקשה חדשה" },
    ]);
    const [after] = await tx.select().from(C).where(eq(C.id, fresh.id));
    await audit(tx, ctx, "create", "claim", fresh.id, null, { ...after, expenseIds });
    await audit(tx, ctx, "resubmit", "claim", claimId, { status: old.status }, { newClaimId: fresh.id, expenseIds });
    return after;
  });
}

export type ResubmissionLinks = {
  /** the claim this one was created from */
  from: { id: string; label: string } | null;
  /** claims created from this one */
  to: { id: string; label: string }[];
};

/** Links between a claim and its resubmissions, in both directions (household-scoped). */
export async function getResubmissionLinks(ctx: TenantContext, claimId: string): Promise<ResubmissionLinks> {
  const A = schema.auditLog;
  const rows = await db
    .select({ entityId: A.entityId, after: A.after })
    .from(A)
    .where(and(eq(A.householdId, ctx.householdId), eq(A.action, "resubmit"), eq(A.entityType, "claim")))
    .orderBy(desc(A.at));
  const pairs = rows
    .map((r) => ({ oldId: r.entityId, newId: (r.after as { newClaimId?: string } | null)?.newClaimId ?? null }))
    .filter((p): p is { oldId: string; newId: string } => !!p.oldId && !!p.newId);
  const fromId = pairs.find((p) => p.newId === claimId)?.oldId ?? null;
  const toIds = pairs.filter((p) => p.oldId === claimId).map((p) => p.newId);
  const ids = [...(fromId ? [fromId] : []), ...toIds];
  if (ids.length === 0) return { from: null, to: [] };
  const found = await db
    .select({ claim: C, providerName: schema.providers.name })
    .from(C)
    .leftJoin(schema.providers, eq(schema.providers.id, C.providerId))
    .where(and(eq(C.householdId, ctx.householdId), inArray(C.id, ids)));
  const label = new Map(found.map((f) => [f.claim.id, labelOf(f.claim, f.providerName)]));
  return {
    from: fromId && label.has(fromId) ? { id: fromId, label: label.get(fromId)! } : null,
    to: toIds.filter((i) => label.has(i)).map((i) => ({ id: i, label: label.get(i)! })),
  };
}
