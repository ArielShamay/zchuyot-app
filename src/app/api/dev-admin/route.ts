import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { DEV_ADMIN_EMAIL, devAdminAllowed, devAdminPassword } from "@/server/dev-admin";
import { ensureDevAdmin } from "@/server/dev-admin-user";

export const dynamic = "force-dynamic";

export async function POST() {
  // Hard guard, independent of everything else: never in production.
  if (process.env.NODE_ENV === "production" || !devAdminAllowed()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  await ensureDevAdmin();
  await auth.api.signInEmail({
    body: { email: DEV_ADMIN_EMAIL, password: devAdminPassword() },
    headers: await headers(),
  });
  return NextResponse.json({ ok: true });
}
