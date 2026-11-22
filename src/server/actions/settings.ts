"use server";

import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { deliverAllPendingNotifications } from "@/server/jobs/deliver";
import { runDailyJobs } from "@/server/services/jobs";
import { requireSession } from "@/server/session";

export type DailyJobsSummary = { households: number; notificationsCreated: number; tasksCreated: number; errors: number; delivered: number };

/** Dev only, platform admin only: runs the daily jobs and delivery right now (what the 07:00 scheduler does). */
export async function runDailyJobsNowAction(): Promise<ActionResult<DailyJobsSummary>> {
  const { user } = await requireSession();
  if (process.env.NODE_ENV === "production" || user.role !== "admin") return fail("הפעולה הזו זמינה רק למנהלי המערכת בסביבת פיתוח.");
  const now = new Date();
  const report = await runDailyJobs(now);
  const delivery = await deliverAllPendingNotifications(now);
  revalidatePath("/");
  revalidatePath("/notifications");
  return ok({
    households: report.households,
    notificationsCreated: report.notificationsCreated,
    tasksCreated: report.tasksCreated,
    errors: report.errors.length,
    delivered: delivery.sent,
  });
}
