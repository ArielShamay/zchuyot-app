import { NextResponse, type NextRequest } from "next/server";
import { checkCronAuth } from "@/server/jobs/cron-auth";
import { deliverAllPendingNotifications } from "@/server/jobs/deliver";
import { runDailyJobs } from "@/server/services/jobs";
import { isDemoModeEnabled } from "@/server/demo";
import { resetDemoHousehold, type DemoResetResult } from "@/server/demo-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET|POST /api/cron/daily  (`Authorization: Bearer $CRON_SECRET` or header `x-cron-secret: $CRON_SECRET`)
 * Runs the daily jobs and then outbound delivery (and, with DEMO_MODE, resets the demo household first). GET is what Vercel Cron sends (see vercel.json); POST for other
 * schedulers (k8s CronJob, curl...).
 */
async function handler(req: NextRequest) {
  const auth = checkCronAuth(req.headers);
  if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "cron_disabled" : "unauthorized" }, { status: auth.status });
  const now = new Date();
  // DEMO_MODE: the shared demo household goes back to its seeded state every day (before the jobs, so they see it fresh).
  let demo: DemoResetResult | { error: true } | undefined;
  if (isDemoModeEnabled()) {
    try {
      demo = await resetDemoHousehold();
    } catch (e) {
      console.error("[cron] demo reset failed", e instanceof Error ? e.message : e);
      demo = { error: true };
    }
  }
  const daily = await runDailyJobs(now);
  const delivery = await deliverAllPendingNotifications(now);
  return NextResponse.json({ ok: true, daily, delivery, ...(demo ? { demo } : {}) });
}

export const GET = handler;
export const POST = handler;
