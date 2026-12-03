import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PUBLIC = ["/login", "/register", "/verify", "/forgot-password", "/reset-password", "/invite", "/privacy", "/terms"];

/**
 * Cheap optimistic gate: no session cookie -> /login. The authoritative check
 * (session validity, household, admin role) happens in layouts via requireSession()/requireAdmin().
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const hasCookie = !!getSessionCookie(request);
  if (!isPublic && !hasCookie) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|offline|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|map)$).*)",
  ],
};
