import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/server/auth";
import { clientIp, DEMO_EMAIL, demoPassword, isDemoModeEnabled } from "@/server/demo";
import { consumeDemoLoginRate, ensureDemoUser, resetDemoPassword } from "@/server/demo-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The very first click seeds the demo household (a few seconds).
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;

function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // same-origin fetches from older browsers may omit it; cross-site POSTs always send it
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * POST /api/demo-login: one click into the shared demo account (DEMO_MODE only; 404 otherwise).
 * Creates the account lazily, then signs in through Better Auth's server API (it sets the session cookie).
 */
export async function POST() {
  if (!isDemoModeEnabled()) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  const h = await headers();
  // Login CSRF: only our own pages may post here (browsers always send Origin on a cross-site POST).
  if (!sameOrigin(h.get("origin"), h.get("x-forwarded-host") ?? h.get("host"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  const rate = await consumeDemoLoginRate(clientIp(h));
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "rate_limited", message: "היו הרבה כניסות בדקה האחרונה. אפשר לנסות שוב בעוד רגע." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rate.retryAfter) } },
    );
  }
  try {
    await ensureDemoUser();
    const signIn = () => auth.api.signInEmail({ body: { email: DEMO_EMAIL, password: demoPassword() }, headers: h });
    try {
      await signIn();
    } catch {
      // e.g. BETTER_AUTH_SECRET was rotated: re-derive the credential and retry once.
      await resetDemoPassword();
      await signIn();
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (e) {
    console.error("[demo-login] failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "failed", message: "כניסת הדמו לא זמינה כרגע. אפשר לנסות שוב בעוד רגע." }, { status: 500, headers: NO_STORE });
  }
}
