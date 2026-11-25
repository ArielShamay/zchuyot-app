import { asc, eq } from "drizzle-orm";
import { todayIso, yearOf } from "@/lib/engines";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { reopenDueSnoozedTasks } from "@/server/dal/tasks";
import { recomputeExpectedRefunds } from "./expectations";
import { runNotificationRulesForHousehold } from "./notifications";
import { cleanupSystemTasks, materializeSystemTasks } from "./system-tasks";

export type DailyJobsReport = {
  startedFor: string;
  households: number;
  expectedRefundsUpdated: number;
  notificationsCreated: number;
  tasksCreated: number;
  duplicateTasksRemoved: number;
  errors: { householdId: string; message: string }[];
};

/**
 * The daily job. Safe to run any number of times a day (every step is idempotent), for all households or a subset.
 * Per household: 1) recompute expected refunds (picks up catalog rate changes), 2) run the 12 notification rules and write
 * in-app notifications for each member, 3) merge legacy duplicate system tasks, 4) materialise system tasks. One failing household never stops the others.
 * `now` is injected so tests (and a future scheduler / cron route) control time.
 *
 * Hook-up (other agent): call `runDailyJobs()` from a cron route / node-cron once a day (e.g. 07:00 Asia/Jerusalem) and
 * register channel delivery with `registerNotificationDelivery` from ./notifications.
 */
export async function runDailyJobs(now: Date = new Date(), opts: { householdIds?: string[] } = {}): Promise<DailyJobsReport> {
  const report: DailyJobsReport = { startedFor: todayIso(now), households: 0, expectedRefundsUpdated: 0, notificationsCreated: 0, tasksCreated: 0, duplicateTasksRemoved: 0, errors: [] };
  const all = await db.select({ id: schema.households.id }).from(schema.households).orderBy(asc(schema.households.createdAt));
  const ids = all.map((h) => h.id).filter((id) => !opts.householdIds || opts.householdIds.includes(id));
  for (const householdId of ids) {
    try {
      const members = await db.select().from(schema.memberships).where(eq(schema.memberships.householdId, householdId));
      const owner = members.find((m) => m.role === "owner");
      if (!owner) continue;
      const ctx: TenantContext = { userId: owner.userId, householdId, role: "owner" };
      report.households += 1;
      const year = yearOf(report.startedFor);
      for (const y of [year - 1, year]) report.expectedRefundsUpdated += (await recomputeExpectedRefunds(ctx, { year: y })).updated;
      const { candidates, created } = await runNotificationRulesForHousehold(householdId, now);
      report.notificationsCreated += created;
      report.duplicateTasksRemoved += (await cleanupSystemTasks(ctx)).removed;
      report.tasksCreated += await materializeSystemTasks(ctx, candidates);
      // snoozed tasks whose date arrived are open again (their reminder fired above)
      await reopenDueSnoozedTasks(ctx, report.startedFor);
    } catch (e) {
      report.errors.push({ householdId, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return report;
}
