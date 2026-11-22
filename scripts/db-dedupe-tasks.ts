/**
 * Merges duplicate OPEN automatic tasks (same claim + reason) left behind by older versions, backfills the claim link,
 * then runs the (idempotent) daily job so the surviving tasks get fresh, absolute-date wording.
 * Manual tasks are never touched. Stop the dev server first: PGlite allows a single process.
 */
import { getDbHandle } from "../src/db/client";

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db, schema } = await import("../src/db");
  const { cleanupSystemTasks } = await import("../src/server/services/system-tasks");
  const { runDailyJobs } = await import("../src/server/services/jobs");
  const households = await db.select({ id: schema.households.id }).from(schema.households);
  let removed = 0;
  let updated = 0;
  for (const h of households) {
    const members = await db.select().from(schema.memberships).where(eq(schema.memberships.householdId, h.id));
    const owner = members.find((m) => m.role === "owner");
    if (!owner) continue;
    const r = await cleanupSystemTasks({ userId: owner.userId, householdId: h.id, role: "owner" });
    removed += r.removed;
    updated += r.updated;
  }
  const report = await runDailyJobs();
  console.log(`[db:dedupe-tasks] duplicates removed: ${removed}, tasks updated: ${updated}, daily job: ${report.tasksCreated} new tasks, ${report.errors.length} errors`);
  await getDbHandle().close();
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
