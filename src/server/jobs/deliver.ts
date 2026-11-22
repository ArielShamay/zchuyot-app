import { asc } from "drizzle-orm";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { deliverPendingNotifications } from "@/server/services/notifications";

export type DeliverAllReport = { users: number; sent: number; errors: number };

/**
 * Outbound delivery (email / push) for every active membership. Idempotent: notifications already delivered on a channel
 * are skipped, quiet hours defer sends to a later run. One failing user never stops the others.
 */
export async function deliverAllPendingNotifications(now: Date = new Date()): Promise<DeliverAllReport> {
  const rows = await db.select().from(schema.memberships).orderBy(asc(schema.memberships.createdAt));
  const report: DeliverAllReport = { users: 0, sent: 0, errors: 0 };
  for (const m of rows) {
    if (m.expiresAt && m.expiresAt <= now) continue;
    const ctx: TenantContext = { userId: m.userId, householdId: m.householdId, role: m.role };
    report.users += 1;
    try {
      report.sent += await deliverPendingNotifications(ctx, now);
    } catch {
      report.errors += 1;
    }
  }
  return report;
}
