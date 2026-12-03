"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { monthBounds } from "@/components/features/receipts/labels";
import { createDocumentRecord, deleteDocumentRecord, getDocument, linkDocument, listDocuments } from "@/server/dal/documents";
import { DomainError, invalid, notFound, runAction } from "@/server/dal/errors";
import { findDuplicateExpense, getExpense, type ExpenseInput } from "@/server/dal/expenses";
import { submitReceiptsNow } from "@/server/dal/claims";
import { listFamilyMembers } from "@/server/dal/profile";
import { getProvider } from "@/server/dal/providers";
import { createExpenseWithExpectation, deleteExpenseWithRecompute, updateExpenseWithExpectation } from "@/server/services/expenses";
import { extractReceipt, type ReceiptExtraction } from "@/server/ocr";
import { requireSession } from "@/server/session";
import { agorotSchema, isoDate, monthKeySchema, optText, parseInput, uuid } from "./_util";
import { readDocumentBytes, removeStoredFileIfUnused } from "./upload-core";

function refresh() {
  revalidatePath("/receipts");
  revalidatePath("/submissions");
  revalidatePath("/");
}

// ---------------- OCR (separate from upload so the form never waits for it) ----------------

export type OcrActionData =
  | { available: true; extraction: ReceiptExtraction }
  | { available: false; message: string };

/** Reads an uploaded receipt with OCR. Never blocks saving: the client prefills what comes back and ignores failures. */
export async function runReceiptOcrAction(input: { documentId: string }): Promise<ActionResult<OcrActionData>> {
  const parsed = z.object({ documentId: uuid }).safeParse(input);
  if (!parsed.success) return fail("הקובץ לא נמצא.");
  const { tenant, isDemo } = await requireSession();
  if (isDemo) return ok<OcrActionData>({ available: false, message: "בדמו אין זיהוי אוטומטי של קבלות. אפשר למלא את הפרטים בעצמך." });
  return runAction(async () => {
    const file = await readDocumentBytes(tenant, parsed.data.documentId);
    if (!file) throw notFound("הקובץ");
    try {
      const res = await extractReceipt({ bytes: file.bytes, mime: file.mime });
      if (res.available) return ok<OcrActionData>({ available: true, extraction: res.extraction });
      return ok<OcrActionData>({ available: false, message: res.message });
    } catch {
      return ok<OcrActionData>({ available: false, message: "לא הצלחנו לקרוא את הקבלה אוטומטית. אפשר למלא את הפרטים בעצמך." });
    }
  });
}

// ---------------- create ----------------

const rowSchema = z.object({
  familyMemberId: uuid,
  amountPaidAgorot: agorotSchema.refine((n) => n > 0, "כדאי להזין את הסכום ששולם."),
  units: z.number().int("מספר המפגשים לא תקין.").min(1, "מספר המפגשים או החודשים צריך להיות לפחות 1.").max(500),
});

const createSchema = z.object({
  documentId: uuid.nullable(),
  providerId: uuid,
  entitlementId: uuid,
  serviceDate: isoDate,
  periodMonth: monthKeySchema.nullable(),
  sessionDates: z.array(isoDate).max(200),
  vatIncluded: z.boolean(),
  receiptNumber: optText(60),
  notes: optText(1000),
  rows: z.array(rowSchema).min(1, "צריך לבחור לפחות בן משפחה אחד.").max(12),
  allowDuplicate: z.boolean().default(false),
  ocr: z.null().optional(),
  /** "Already submitted on the Ministry site": a claim is created right away in status "submitted". */
  alreadySubmitted: z.boolean().default(false),
  modReferenceNumber: optText(60),
});
export type CreateReceiptInput = z.input<typeof createSchema>;

export type CreatedReceiptItem = {
  id: string;
  serial: number;
  memberName: string;
  amountPaidAgorot: number;
  expectedRefundAgorot: number | null;
  expectedStatus: "known" | "unknown" | "over_quota" | "over_cap";
  explanationHe: string | null;
};
export type CreateReceiptData =
  | { status: "created"; providerName: string; month: string; items: CreatedReceiptItem[]; claimId: string | null }
  | { status: "duplicate"; existingId: string };

/**
 * Creates one expense per beneficiary row (several rows = a receipt split between family members), computes the expected
 * refund with the engine and attaches the uploaded file. Exact duplicates are reported (not created) unless allowDuplicate.
 */
export async function createReceiptAction(input: CreateReceiptInput): Promise<ActionResult<CreateReceiptData>> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const d = parseInput(createSchema, input);
    const provider = await getProvider(tenant, d.providerId);
    if (!provider) throw notFound("הספק");
    const members = await listFamilyMembers(tenant, { includeInactive: true });
    const nameOf = new Map(members.map((m) => [m.id, m.name]));
    if (d.rows.some((r) => !nameOf.has(r.familyMemberId))) throw notFound("בן המשפחה");
    if (new Set(d.rows.map((r) => r.familyMemberId)).size !== d.rows.length) throw invalid("כל בן משפחה יכול להופיע פעם אחת בחלוקה.");
    const doc = d.documentId ? await getDocument(tenant, d.documentId) : null;
    if (d.documentId && !doc) throw notFound("הקובץ");

    const period = d.periodMonth ? monthBounds(d.periodMonth) : null;
    const inputs: ExpenseInput[] = d.rows.map((r) => ({
      familyMemberId: r.familyMemberId,
      providerId: d.providerId,
      entitlementId: d.entitlementId,
      serviceDate: d.serviceDate,
      periodFrom: period?.from ?? null,
      periodTo: period?.to ?? null,
      units: r.units,
      sessionDates: [...new Set(d.sessionDates)].sort(),
      amountPaidAgorot: r.amountPaidAgorot,
      vatIncluded: d.vatIncluded,
      receiptNumber: d.receiptNumber,
      notes: d.notes,
      ocrRaw: d.ocr ?? null,
      status: "pending_submission",
    }));

    if (!d.allowDuplicate) {
      for (const e of inputs) {
        const dup = await findDuplicateExpense(tenant, e);
        if (dup) return ok<CreateReceiptData>({ status: "duplicate", existingId: dup.id });
      }
    }

    const items: CreatedReceiptItem[] = [];
    let first = true;
    for (const e of inputs) {
      let created;
      try {
        created = await createExpenseWithExpectation(tenant, e, { allowDuplicate: d.allowDuplicate });
      } catch (err) {
        if (err instanceof DomainError && err.code === "conflict" && typeof err.details?.existingId === "string") {
          if (items.length === 0) return ok<CreateReceiptData>({ status: "duplicate", existingId: err.details.existingId });
        }
        throw err;
      }
      if (doc) {
        if (first) {
          await linkDocument(tenant, doc.id, "expense", created.id);
        } else {
          // One documents row per expense (they share the stored file) so each receipt shows its image.
          await createDocumentRecord(tenant, {
            kind: "receipt",
            storageKey: doc.storageKey,
            mime: doc.mime,
            size: doc.size,
            sha256: doc.sha256,
            originalName: doc.originalName,
            encrypted: doc.encrypted,
            entityType: "expense",
            entityId: created.id,
          });
        }
      }
      first = false;
      items.push({
        id: created.id,
        serial: created.serial,
        memberName: nameOf.get(created.familyMemberId) ?? "",
        amountPaidAgorot: created.amountPaidAgorot,
        expectedRefundAgorot: created.expectedRefundAgorot,
        expectedStatus: created.expectedStatus,
        explanationHe: created.expectedExplanationHe,
      });
    }
    let claimId: string | null = null;
    if (d.alreadySubmitted) {
      const claim = await submitReceiptsNow(
        tenant,
        items.map((i) => i.id),
        { modReferenceNumber: d.modReferenceNumber },
      );
      claimId = claim.id;
      revalidatePath("/claims");
    }
    refresh();
    return ok<CreateReceiptData>({ status: "created", providerName: provider.name, month: d.serviceDate.slice(0, 7), items, claimId });
  });
}

// ---------------- update ----------------

const updateSchema = z.object({
  id: uuid,
  providerId: uuid,
  familyMemberId: uuid,
  entitlementId: uuid,
  serviceDate: isoDate,
  periodMonth: monthKeySchema.nullable(),
  units: z.number().int("המספר לא תקין.").min(1, "מספר המפגשים או החודשים צריך להיות לפחות 1.").max(500),
  sessionDates: z.array(isoDate).max(200),
  amountPaidAgorot: agorotSchema.refine((n) => n > 0, "כדאי להזין את הסכום ששולם."),
  vatIncluded: z.boolean(),
  receiptNumber: optText(60),
  notes: optText(1000),
});
export type UpdateReceiptInput = z.input<typeof updateSchema>;

export async function updateReceiptAction(input: UpdateReceiptInput): Promise<ActionResult> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const d = parseInput(updateSchema, input);
    const before = await getExpense(tenant, d.id);
    if (!before) throw notFound("הקבלה");
    const dup = await findDuplicateExpense(tenant, {
      providerId: d.providerId,
      familyMemberId: d.familyMemberId,
      serviceDate: d.serviceDate,
      amountPaidAgorot: d.amountPaidAgorot,
      receiptNumber: d.receiptNumber,
    });
    if (dup && dup.id !== d.id) return fail("כבר יש קבלה עם אותם פרטים. אפשר לפתוח אותה מרשימת הקבלות.");
    const period = d.periodMonth ? monthBounds(d.periodMonth) : null;
    await updateExpenseWithExpectation(tenant, d.id, {
      providerId: d.providerId,
      familyMemberId: d.familyMemberId,
      entitlementId: d.entitlementId,
      serviceDate: d.serviceDate,
      periodFrom: period?.from ?? null,
      periodTo: period?.to ?? null,
      units: d.units,
      sessionDates: [...new Set(d.sessionDates)].sort(),
      amountPaidAgorot: d.amountPaidAgorot,
      vatIncluded: d.vatIncluded,
      receiptNumber: d.receiptNumber,
      notes: d.notes,
    });
    refresh();
    revalidatePath(`/receipts/${d.id}`);
    return ok();
  });
}

// ---------------- delete ----------------

/** Deletes the receipt, recomputes the expectations and removes its stored file (unless another receipt still uses it). */
export async function deleteReceiptAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid }).safeParse(input);
  if (!parsed.success) return fail("הקבלה לא נמצאה.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    const docs = await listDocuments(tenant, { entityType: "expense", entityId: parsed.data.id });
    await deleteExpenseWithRecompute(tenant, parsed.data.id); // throws a calm "conflict" when the receipt is part of a claim
    for (const doc of docs) {
      const row = await deleteDocumentRecord(tenant, doc.id);
      await removeStoredFileIfUnused(tenant, row.storageKey);
    }
    refresh();
    return ok();
  });
}
