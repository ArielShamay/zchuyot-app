import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };

/** GET /api/health: liveness + database reachability. No auth, no sensitive data (errors are never echoed). */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: "ok", db: "ok" }, { headers: HEADERS });
  } catch {
    return NextResponse.json({ status: "error", db: "error" }, { status: 503, headers: HEADERS });
  }
}
