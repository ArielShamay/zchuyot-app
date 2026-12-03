"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { createDocumentRecord, getPayslipLine, listPayslipCodes, savePayslip, setPayslipLineMatched } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { parsePayslipPdf, type PayslipResult } from "@/server/payslip";
import { createPaymentFromPayslipLine } from "@/server/services/payslip-matching";
import { getStorage, MAX_FILE_BYTES, StorageError, validateUpload } from "@/server/storage";
import { canWrite } from "@/lib/tenant";
import { requireSession } from "@/server/session";
import { allocationSchema, resolveAllocations, UnknownEntitlementError } from "./money-allocations";

export type ParsedPayslip = {
  documentId: string;
  month: string | null;
  lines: { code: string; label: string; currentAgorot: number; diffAgorot: number }[];
  bankTransferAgorot: number | null;
  confidence: number;
  source: PayslipResult["source"];
  needsManual: boolean;
};

/**
 * Takes a payslip PDF from a FormData ("file"), stores it encrypted in the vault, and extracts the lines.
 * Nothing is saved as a payslip yet: the person reviews and confirms in the UI first.
 */
export async function parsePayslipAction(formData: FormData): Promise<ActionResult<ParsedPayslip>> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("לא התקבל קובץ. אפשר לבחור את תלוש ה-PDF שוב.");
  const session = await requireSession();
  if (session.isDemo) return fail("בדמו אי אפשר להעלות קבצים. הדמו משותף לכל המבקרים.");
  if (!canWrite(session.tenant)) return fail("יש לך הרשאת צפייה בלבד, ולכן אי אפשר להעלות תלוש.");
  if (file.size > MAX_FILE_BYTES) return fail(`הקובץ גדול מדי. אפשר להעלות קבצים עד ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`);
  return runAction(async () => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let mime;
    try {
      mime = validateUpload(bytes, file.type || undefined);
    } catch (e) {
      return fail(e instanceof StorageError ? `${e.message}.` : "לא הצלחנו לקרוא את הקובץ.");
    }
    if (mime !== "application/pdf") return fail("הקריאה האוטומטית עובדת עם קובץ PDF של התלוש. אפשר גם להזין את השורות ידנית.");
    const stored = await getStorage().put({ bytes, declaredMime: file.type || undefined });
    let doc;
    try {
      doc = await createDocumentRecord(session.tenant, {
        kind: "payslip",
        storageKey: stored.key,
        mime: stored.mime,
        size: stored.size,
        sha256: stored.sha256,
        originalName: file.name.slice(0, 200),
        encrypted: true,
        entityType: null,
        entityId: null,
      });
    } catch (e) {
      await getStorage().delete(stored.key).catch(() => undefined); // never leave an orphan blob behind
      throw e;
    }
    const codes = (await listPayslipCodes()).map((c) => c.code);
    let result: PayslipResult | null = null;
    try {
      result = await parsePayslipPdf(bytes, { knownCodes: codes });
    } catch {
      result = null;
    }
    return ok({
      documentId: doc.id,
      month: result?.month ?? null,
      lines: (result?.lines ?? []).map((l) => ({ code: l.code, label: l.label, currentAgorot: l.current_agorot, diffAgorot: l.diff_agorot })),
      bankTransferAgorot: result?.bank_transfer_agorot ?? null,
      confidence: result?.confidence ?? 0,
      source: result?.source ?? "text",
      needsManual: !result || result.lines.length === 0,
    });
  });
}

const saveSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  documentId: z.string().uuid().nullable().optional(),
  parsed: z.boolean(),
  totalAgorot: z.number().int().nullable().optional(),
  lines: z
    .array(
      z.object({
        code: z.string().trim().max(12).nullable().optional(),
        label: z.string().trim().min(1).max(200),
        currentAgorot: z.number().int(),
        diffAgorot: z.number().int().optional(),
      }),
    )
    .min(1)
    .max(100),
});

/** Saves the confirmed payslip (one per month: saving again replaces its lines and resets the matching). */
export async function savePayslipAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לבחור חודש ולהשאיר לפחות שורה אחת עם נושא וסכום.");
  const session = await requireSession();
  return runAction(async () => {
    const res = await savePayslip(session.tenant, {
      month: `${parsed.data.month}-01`,
      documentId: parsed.data.documentId ?? null,
      parsed: parsed.data.parsed,
      totalAgorot: parsed.data.totalAgorot ?? null,
      lines: parsed.data.lines.map((l) => ({ code: l.code || null, label: l.label, currentAgorot: l.currentAgorot, diffAgorot: l.diffAgorot ?? 0 })),
    });
    revalidatePath("/money/payslips");
    revalidatePath("/money");
    return ok({ id: res.payslip.id });
  });
}

const matchSchema = z.object({ lineId: z.string().uuid(), allocations: z.array(allocationSchema).max(30) });

/** Confirms a line: creates the payment, allocates it to claims / grants (may be split), marks the line as matched. */
export async function matchPayslipLineAction(input: unknown): Promise<ActionResult<{ paymentId: string }>> {
  const parsed = matchSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לבחור יעד וסכום חיובי לכל שיוך.");
  const session = await requireSession();
  return runAction(async () => {
    const line = await getPayslipLine(session.tenant, parsed.data.lineId);
    if (!line) return fail("לא מצאנו את שורת התלוש.");
    if (line.matched) return fail("השורה הזו כבר הותאמה.");
    const total = parsed.data.allocations.reduce((s, a) => s + a.amountAgorot, 0);
    if (total > line.currentAgorot) return fail("סכום השיוכים גדול מסכום השורה.");
    let resolved;
    try {
      resolved = await resolveAllocations(parsed.data.allocations);
    } catch (e) {
      if (e instanceof UnknownEntitlementError) return fail("לא מצאנו את המענק שנבחר. אפשר לרענן את הדף ולנסות שוב.");
      throw e;
    }
    const payment = await createPaymentFromPayslipLine(session.tenant, parsed.data.lineId, resolved);
    revalidatePath(`/money/payslips/${line.payslipId}`);
    revalidatePath("/money");
    revalidatePath("/claims");
    return ok({ paymentId: payment.id });
  });
}

/** "לא קשור להחזר": marks the line as handled without creating a payment (e.g. the basic monthly benefit). */
export async function dismissPayslipLineAction(lineId: string): Promise<ActionResult<void>> {
  if (!z.string().uuid().safeParse(lineId).success) return fail("לא מצאנו את שורת התלוש.");
  const session = await requireSession();
  return runAction(async () => {
    const line = await setPayslipLineMatched(session.tenant, lineId, true);
    revalidatePath(`/money/payslips/${line.payslipId}`);
    return ok();
  });
}
