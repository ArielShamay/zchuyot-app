import { NextResponse, type NextRequest } from "next/server";
import { format } from "date-fns";
import { he } from "date-fns/locale";
import { z } from "zod";
import type { TenantContext } from "@/lib/tenant";
import { getPrimaryMembership } from "@/server/auth";
import { listDocumentsForEntities, listExpensesByIds, previewMonthlyBaskets } from "@/server/dal";
import { mergeToPdf, type CoverItem, type MergeInput } from "@/server/pdf";
import { getSession } from "@/server/session";
import { getStorage } from "@/server/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;

const query = z.object({
  providerId: z.uuid(),
  entitlementId: z.uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
});

/** "2026-11" -> "נובמבר 2026". */
const monthLabelHe = (month: string) => format(new Date(`${month}-01T12:00:00`), "LLLL yyyy", { locale: he });

const json = (body: unknown, status: number) => NextResponse.json(body, { status, headers: HEADERS });

/** Merged PDF of all receipt files in one monthly basket. Authenticated and household-scoped. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return json({ error: "unauthorized" }, 401);
  const membership = await getPrimaryMembership(session.user.id);
  if (!membership) return json({ error: "unauthorized" }, 401);
  const tenant: TenantContext = { userId: session.user.id, householdId: membership.householdId, role: membership.role };

  const q = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return json({ error: "bad_request" }, 400);

  const baskets = await previewMonthlyBaskets(tenant, { month: q.data.month });
  const basket = baskets.find((b) => b.providerId === q.data.providerId && b.entitlementId === q.data.entitlementId);
  if (!basket) return json({ error: "not_found" }, 404);

  const [ordered, docs] = await Promise.all([listExpensesByIds(tenant, basket.expenseIds), listDocumentsForEntities(tenant, "expense", basket.expenseIds)]);

  const inputs: MergeInput[] = [];
  const items: CoverItem[] = [];
  for (const e of ordered) {
    for (const d of docs.filter((x) => x.entityId === e.id)) {
      try {
        const bytes = await getStorage().get(d.storageKey);
        inputs.push({ bytes: new Uint8Array(bytes), mime: d.mime, name: d.originalName ?? undefined });
        items.push({ date: e.serviceDate, receiptNumber: e.receiptNumber, amountAgorot: e.amountPaidAgorot });
      } catch {
        // An unreadable stored file is reported through the skipped count below; never leak storage details.
        inputs.push({ bytes: new Uint8Array(), mime: "application/octet-stream", name: d.originalName ?? undefined });
        items.push({ date: e.serviceDate, receiptNumber: e.receiptNumber, amountAgorot: e.amountPaidAgorot });
      }
    }
  }
  if (inputs.length === 0) return json({ error: "no_files" }, 404);

  const merged = await mergeToPdf(inputs, { cover: { title: `סל הגשה — ${basket.providerName} — ${monthLabelHe(q.data.month)}`, items } });
  if (merged.pageCount === 0 || merged.skipped.length === inputs.length) return json({ error: "nothing_mergeable" }, 422);

  return new NextResponse(new Uint8Array(merged.bytes), {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": "application/pdf",
      "Content-Length": String(merged.bytes.length),
      "Content-Disposition": `attachment; filename="receipts-${q.data.month}.pdf"`,
      "X-Skipped-Files": String(merged.skipped.length),
    },
  });
}
