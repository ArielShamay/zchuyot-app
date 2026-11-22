import { canWrite, type TenantContext } from "@/lib/tenant";
import { assertEntityRef, db } from "@/server/dal/_shared";
import { createDocumentRecord, getDocument, isStorageKeyInUse, type DocumentRow } from "@/server/dal/documents";
import { forbidden, invalid } from "@/server/dal/errors";
import { getExpense } from "@/server/dal/expenses";
import { findDocumentBySha256 } from "@/server/dal/lookups";
import { getStorage, MAX_FILE_BYTES, sha256Hex, StorageError } from "@/server/storage";

/** Plain, client-safe document summary. */
export type DocumentSummary = {
  id: string;
  kind: DocumentRow["kind"];
  mime: string;
  size: number;
  originalName: string | null;
  entityType: string | null;
  entityId: string | null;
};

export const toSummary = (d: DocumentRow): DocumentSummary => ({
  id: d.id,
  kind: d.kind,
  mime: d.mime,
  size: d.size,
  originalName: d.originalName,
  entityType: d.entityType,
  entityId: d.entityId,
});

export type UploadOutcome =
  | { status: "stored"; document: DocumentSummary }
  /** The same file was already uploaded but never attached to anything: reused instead of stored twice. */
  | { status: "reused"; document: DocumentSummary }
  /** The same file is already attached to a receipt: the caller offers to open it. */
  | { status: "duplicate"; document: DocumentSummary; expenseId: string };

const STORAGE_MESSAGES: Record<StorageError["code"], string> = {
  too_large: `הקובץ גדול מדי. אפשר להעלות קבצים עד ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`,
  empty: "הקובץ ריק. אפשר לנסות לצלם או לבחור אותו שוב.",
  unsupported_type: "סוג הקובץ לא נתמך. אפשר להעלות תמונה (JPG, PNG, WEBP, HEIC) או PDF.",
  mime_mismatch: "הקובץ לא נראה כמו תמונה או PDF תקינים. אפשר לנסות קובץ אחר.",
  not_found: "הקובץ לא נמצא.",
  corrupt: "הקובץ לא נקרא כמו שצריך. אפשר לנסות שוב.",
  bad_key: "לא הצלחנו לשמור את הקובץ. אפשר לנסות שוב.",
};

export type UploadOptions = {
  kind: DocumentRow["kind"];
  entityType?: string | null;
  entityId?: string | null;
  /** Upload again even though the same bytes already exist. */
  allowDuplicateFile?: boolean;
  originalName?: string | null;
  declaredMime?: string;
};

/**
 * Encrypts and stores the bytes and creates the documents row. Dedupes by sha256 inside the household:
 * an identical file attached to a receipt -> "duplicate" (nothing stored); an identical unattached file -> "reused".
 * Throws DomainError (Hebrew) for validation problems.
 */
export async function storeUpload(ctx: TenantContext, bytes: Uint8Array, opts: UploadOptions): Promise<UploadOutcome> {
  if (!canWrite(ctx)) throw forbidden("יש לך הרשאת צפייה בלבד, ולכן אי אפשר להעלות קבצים.");
  if (bytes.length === 0) throw invalid(STORAGE_MESSAGES.empty);
  if (bytes.length > MAX_FILE_BYTES) throw invalid(STORAGE_MESSAGES.too_large);

  await assertEntityRef(db, ctx, opts.entityType, opts.entityId); // before anything is stored
  const sha = sha256Hex(bytes);
  if (!opts.allowDuplicateFile) {
    const existing = await findDocumentBySha256(ctx, sha);
    if (existing) {
      if (existing.entityType === "expense" && existing.entityId && (await getExpense(ctx, existing.entityId))) {
        return { status: "duplicate", document: toSummary(existing), expenseId: existing.entityId };
      }
      if (!existing.entityType) return { status: "reused", document: toSummary(existing) };
    }
  }

  let stored;
  try {
    stored = await getStorage().put({ bytes, declaredMime: opts.declaredMime });
  } catch (e) {
    if (e instanceof StorageError) throw invalid(STORAGE_MESSAGES[e.code]);
    throw e;
  }
  try {
    const row = await createDocumentRecord(ctx, {
      kind: opts.kind,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      sha256: stored.sha256,
      originalName: opts.originalName?.slice(0, 200) || null,
      encrypted: true,
      entityType: opts.entityType ?? null,
      entityId: opts.entityId ?? null,
    });
    return { status: "stored", document: toSummary(row) };
  } catch (e) {
    await getStorage().delete(stored.key).catch(() => undefined); // never leave an orphan file behind
    throw e;
  }
}

/** Reads and decrypts a document of the household (for OCR). */
export async function readDocumentBytes(ctx: TenantContext, documentId: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const doc = await getDocument(ctx, documentId);
  if (!doc) return null;
  try {
    return { bytes: await getStorage().get(doc.storageKey), mime: doc.mime };
  } catch (e) {
    if (e instanceof StorageError) return null;
    throw e;
  }
}

/** Deletes the stored file only when no other documents row (e.g. the sibling rows of a split receipt) still uses it. */
export async function removeStoredFileIfUnused(ctx: TenantContext, storageKey: string): Promise<void> {
  if (await isStorageKeyInUse(ctx, storageKey)) return;
  await getStorage().delete(storageKey);
}
