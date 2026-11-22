import { NextResponse, type NextRequest } from "next/server";
import { checkCronAuth } from "@/server/jobs/cron-auth";
import { deliverAllPendingNotifications } from "@/server/jobs/deliver";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/cron/deliver: outbound notification delivery only (every ~15 minutes). Same secret as /daily. */
export async function POST(req: NextRequest) {
  const auth = checkCronAuth(req.headers);
  if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "cron_disabled" : "unauthorized" }, { status: auth.status });
  return NextResponse.json({ ok: true, delivery: await deliverAllPendingNotifications(new Date()) });
}
