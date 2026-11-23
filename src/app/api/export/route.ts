import { NextResponse, type NextRequest } from "next/server";
import { getPrimaryMembership } from "@/server/auth";
import { exportHouseholdData } from "@/server/dal/export";
import { getSession } from "@/server/session";
import { DEMO_FEATURE_LOCKED, isDemoUser } from "@/server/demo";
import { getStorage } from "@/server/storage";
import type { TenantContext } from "@/lib/tenant";
import { createZip, type ZipEntry } from "./zip";
import { buildWorkbook } from "./workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;

function disposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * GET /api/export            -> ZIP: household.xlsx (every table) + documents/ (decrypted files)
 * GET /api/export?format=xlsx -> just the Excel workbook
 * Any member can export what they can already read. Authenticated by session; 401 (not a redirect) for fetch callers.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: HEADERS });
  // The shared demo account cannot export (calm Hebrew message for the browser download).
  if (isDemoUser(session.user)) return NextResponse.json({ error: "demo", message: DEMO_FEATURE_LOCKED }, { status: 403, headers: HEADERS });
  const membership = await getPrimaryMembership(session.user.id);
  if (!membership) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: HEADERS });
  const tenant: TenantContext = { userId: session.user.id, householdId: membership.householdId, role: membership.role };

  const data = await exportHouseholdData(tenant);
  const stamp = data.exportedAt.slice(0, 10);
  const workbook = await buildWorkbook(data);

  if (req.nextUrl.searchParams.get("format") === "xlsx") {
    return new NextResponse(new Uint8Array(workbook), {
      status: 200,
      headers: {
        ...HEADERS,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Length": String(workbook.length),
        "Content-Disposition": disposition(`zchuyot-export-${stamp}.xlsx`),
      },
    });
  }

  const entries: ZipEntry[] = [{ name: "household.xlsx", data: workbook }];
  const missing: string[] = [];
  const storage = getStorage();
  const used = new Set<string>();
  for (const d of data.documents) {
    try {
      const bytes = await storage.get(d.storageKey);
      const base = (d.originalName ?? `document-${d.id.slice(0, 8)}`).replace(/[\\/]/g, "_");
      let name = `documents/${d.id.slice(0, 8)}-${base}`;
      while (used.has(name)) name += "_";
      used.add(name);
      entries.push({ name, data: bytes });
    } catch {
      missing.push(d.id);
    }
  }
  if (missing.length > 0) {
    entries.push({ name: "documents/_לא-נמצאו.txt", data: Buffer.from(`לא הצלחנו לקרוא ${missing.length} מסמכים:\n${missing.join("\n")}\n`, "utf8") });
  }
  const zip = createZip(entries);
  return new NextResponse(new Uint8Array(zip), {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": "application/zip",
      "Content-Length": String(zip.length),
      "Content-Disposition": disposition(`zchuyot-export-${stamp}.zip`),
    },
  });
}
