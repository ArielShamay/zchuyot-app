import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/session";
import { getPrimaryMembership } from "@/server/auth";
import { canAccessDocument } from "@/server/storage/access";
import { getStorage, StorageError } from "@/server/storage";
import type { TenantContext } from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAFE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  // Uploaded PDFs/images must never run script or be framed elsewhere.
  "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
} as const;

function notFound() {
  return NextResponse.json({ error: "not_found" }, { status: 404, headers: SAFE_HEADERS });
}

/** Content-Disposition with an ASCII fallback plus RFC 5987 UTF-8 name (Hebrew file names). */
function disposition(kind: "inline" | "attachment", name: string): string {
  const clean = name.replace(/[\r\n"\\/]/g, "_").slice(0, 150) || "file";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  // Answer 401 (not a redirect) so <img>/fetch callers get a clean failure.
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: SAFE_HEADERS });
  const membership = await getPrimaryMembership(session.user.id);
  if (!membership) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: SAFE_HEADERS });
  const tenant: TenantContext = {
    userId: session.user.id,
    householdId: membership.householdId,
    role: membership.role,
  };

  const { id } = await ctx.params;
  const doc = await canAccessDocument(tenant, id);
  if (!doc) return notFound();

  let bytes: Buffer;
  try {
    bytes = await getStorage().get(doc.storageKey);
  } catch (e) {
    if (e instanceof StorageError && (e.code === "not_found" || e.code === "bad_key")) return notFound();
    console.error("[files] read failed", e instanceof StorageError ? e.code : "unknown");
    return NextResponse.json({ error: "read_failed" }, { status: 500, headers: SAFE_HEADERS });
  }

  const download = req.nextUrl.searchParams.get("download") === "1";
  const name = doc.originalName ?? `document-${id.slice(0, 8)}.${EXT[doc.mime] ?? "bin"}`;
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...SAFE_HEADERS,
      "Content-Type": doc.mime,
      "Content-Length": String(bytes.length),
      "Content-Disposition": disposition(download ? "attachment" : "inline", name),
    },
  });
}
