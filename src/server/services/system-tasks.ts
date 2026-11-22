import type { NotificationCandidate, NotificationKind } from "@/lib/engines";
import type { TenantContext } from "@/server/dal/_shared";
import { dedupeSystemTasks, upsertSystemTask } from "@/server/dal/tasks";

/** Notification kinds that also deserve a task in the to-do list (the others are pure information). */
const TASK_KINDS = new Set<NotificationKind>([
  "monthly_submission",
  "claim_unpaid_45d",
  "claim_balance_30d",
  "completion_untouched",
  "approval_expiring",
  "grant_missing",
  "event_deadline",
  "entitlement_deadline",
]);

/**
 * Materialises system tasks from rule candidates. Idempotent: the task key is derived from the notification dedupe key,
 * so running it every day never creates the same task twice. Returns the number of NEW tasks.
 */
export async function materializeSystemTasks(ctx: TenantContext, candidates: NotificationCandidate[]): Promise<number> {
  let created = 0;
  for (const c of candidates) {
    if (!TASK_KINDS.has(c.kind)) continue;
    // Claim-related candidates share the key with the claim transition tasks, so there is ONE task per (claim, reason).
    const r = await upsertSystemTask(ctx, {
      systemKey: c.taskKey ?? `notif:${c.dedupeKey}`,
      title: c.titleHe,
      description: c.bodyHe,
      dueOn: c.dueOn,
      priority: c.priority,
      relatedType: c.claimId ? "claim" : c.providerId ? "provider" : c.kind,
      relatedId: c.claimId ?? c.providerId ?? null,
    });
    if (r.created) created += 1;
  }
  return created;
}

/** Merges duplicate open automatic tasks left by older versions and backfills claim links. Safe to run any time. */
export async function cleanupSystemTasks(ctx: TenantContext): Promise<{ removed: number; updated: number }> {
  return dedupeSystemTasks(ctx);
}
