import cron from "node-cron";
import { env } from "@/env";
import { runDailyJobs } from "@/server/services/jobs";
import { deliverAllPendingNotifications } from "./deliver";

export const SCHEDULER_TIMEZONE = "Asia/Jerusalem";
/** Daily jobs at 07:00 Israel time. */
export const DAILY_CRON = "0 7 * * *";
/** Outbound delivery every 15 minutes. */
export const DELIVER_CRON = "*/15 * * * *";

type SchedulerState = { started: boolean; tasks: { stop: () => unknown }[] };
const KEY = Symbol.for("zchuyot.scheduler");
const g = globalThis as unknown as { [KEY]?: SchedulerState };

function log(msg: string) {
  console.log(`[scheduler] ${msg}`);
}

/**
 * Starts the in-process scheduler exactly once per server process (the state lives on globalThis, so dev HMR and repeated
 * `register()` calls never double-start it). Disable with DISABLE_SCHEDULER=true (e.g. when an external cron calls
 * POST /api/cron/daily instead). Never throws.
 */
export function startScheduler(): { started: boolean } {
  if (env.DISABLE_SCHEDULER) return { started: false };
  if (g[KEY]?.started) return { started: false };
  const tasks: SchedulerState["tasks"] = [];
  try {
    tasks.push(
      cron.schedule(
        DAILY_CRON,
        async () => {
          try {
            const r = await runDailyJobs(new Date());
            log(`daily jobs: ${r.households} households, ${r.notificationsCreated} notifications, ${r.errors.length} errors`);
          } catch (e) {
            log(`daily jobs failed: ${e instanceof Error ? e.message : "unknown"}`);
          }
        },
        { timezone: SCHEDULER_TIMEZONE, name: "daily-jobs", noOverlap: true },
      ),
      cron.schedule(
        DELIVER_CRON,
        async () => {
          try {
            await deliverAllPendingNotifications(new Date());
          } catch (e) {
            log(`delivery failed: ${e instanceof Error ? e.message : "unknown"}`);
          }
        },
        { timezone: SCHEDULER_TIMEZONE, name: "deliver-notifications", noOverlap: true },
      ),
    );
  } catch (e) {
    log(`could not start: ${e instanceof Error ? e.message : "unknown"}`);
    return { started: false };
  }
  g[KEY] = { started: true, tasks };
  log(`started (daily ${DAILY_CRON}, delivery ${DELIVER_CRON}, ${SCHEDULER_TIMEZONE})`);
  return { started: true };
}

/** Test helper. */
export function stopScheduler() {
  for (const t of g[KEY]?.tasks ?? []) void t.stop();
  g[KEY] = undefined;
}

export { deliverAllPendingNotifications } from "./deliver";
