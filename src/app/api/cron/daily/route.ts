import { NextResponse, type NextRequest } from "next/server";
import { checkCronAuth } from "@/server/jobs/cron-auth";
import { deliverAllPendingNotifications } from "@/server/jobs/deliver";
import { runDailyJobs } from "@/server/services/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET|POST /api/cron/daily  (`Authorization: Bearer $CRON_SECRET` or header `x-cron-secret: $CRON_SECRET`)
 * Runs the daily jobs and then outbound delivery. GET is what Vercel Cron sends (see vercel.json); POST for other
 * schedulers (k8s CronJob, curl...).
 */
async function handler(req: NextRequest) {
  const auth = checkCronAuth(req.headers);
  if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "cron_disabled" : "unauthorized" }, { status: auth.status });
  const now = new Date();
  const daily = await runDailyJobs(now);
  const delivery = await deliverAllPendingNotifications(now);
  return NextResponse.json({ ok: true, daily, delivery });
}

export const GET = handler;
export const POST = handler;
