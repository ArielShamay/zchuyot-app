import { isDemoUser } from "@/server/demo";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok } from "@/lib/action-result";
import { canWrite, type TenantContext } from "@/lib/tenant";
import { getPrimaryMembership } from "@/server/auth";
import { storeUpload, type UploadOutcome } from "@/server/actions/upload-core";
import { DomainError } from "@/server/dal/errors";
import { getSession } from "@/server/session";
import { MAX_FILE_BYTES } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = ["receipt", "approval", "payslip", "letter", "form", "other"] as const;
const fieldsSchema = z.object({
  kind: z.enum(KINDS).default("other"),
  entityType: z.string().max(40).optional(),
  entityId: z.uuid().optional(),
  allowDuplicateFile: z.boolean().default(false),
});

const MULTIPART_OVERHEAD_BYTES = 256 * 1024;
const TOO_LARGE = `הקובץ גדול מדי. אפשר להעלות קבצים עד ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`;
const noStore = { "Cache-Control": "private, no-store" };

/**
 * File upload endpoint (multipart). Used instead of a Server Action because camera photos and PDFs can exceed the
 * 1MB default body limit of Server Actions. Same checks as an action: session, write role, mime sniffing, sha256 dedupe.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  const membership = session ? await getPrimaryMembership(session.user.id) : null;
  if (!session || !membership) return NextResponse.json(fail("צריך להתחבר מחדש כדי להעלות קובץ."), { status: 401, headers: noStore });
  const tenant: TenantContext = { userId: session.user.id, householdId: membership.householdId, role: membership.role };

  if (!canWrite(tenant)) return NextResponse.json(fail("יש לך הרשאת צפייה בלבד, ולכן אי אפשר להעלות קבצים."), { status: 403, headers: noStore });
  // The demo account is shared by every visitor: no uploads (files would be visible to all, and storage is ours).
  if (isDemoUser(session.user)) return NextResponse.json(fail("בדמו אי אפשר להעלות קבצים. הדמו משותף לכל המבקרים."), { status: 403, headers: noStore });
  // Reject oversized bodies before buffering / parsing the multipart payload (the header can lie, file.size is checked too).
  const declared = Number(req.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return NextResponse.json(fail("לא הצלחנו לקבל את הקובץ. אפשר לנסות שוב."), { status: 411, headers: noStore });
  if (declared > MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES) return NextResponse.json(fail(TOO_LARGE), { status: 413, headers: noStore });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(fail("לא הצלחנו לקבל את הקובץ. אפשר לנסות שוב."), { status: 400, headers: noStore });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json(fail("לא נבחר קובץ."), { status: 400, headers: noStore });
  if (file.size > MAX_FILE_BYTES) return NextResponse.json(fail(TOO_LARGE), { status: 413, headers: noStore });

  const parsed = fieldsSchema.safeParse({
    kind: (form.get("kind") as string | null) || undefined,
    entityType: (form.get("entityType") as string | null) || undefined,
    entityId: (form.get("entityId") as string | null) || undefined,
    allowDuplicateFile: form.get("allowDuplicateFile") === "1",
  });
  if (!parsed.success) return NextResponse.json(fail("חלק מהפרטים לא תקינים. אפשר לנסות שוב."), { status: 400, headers: noStore });

  try {
    const outcome: UploadOutcome = await storeUpload(tenant, new Uint8Array(await file.arrayBuffer()), {
      ...parsed.data,
      originalName: file.name,
      declaredMime: file.type || undefined,
    });
    return NextResponse.json(ok(outcome), { headers: noStore });
  } catch (e) {
    if (e instanceof DomainError) return NextResponse.json(fail(e.messageHe), { status: e.code === "forbidden" ? 403 : 400, headers: noStore });
    console.error("[upload] failed", e instanceof Error ? e.name : "unknown");
    return NextResponse.json(fail("לא הצלחנו לשמור את הקובץ. אפשר לנסות שוב."), { status: 500, headers: noStore });
  }
}
