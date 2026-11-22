"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { deleteDocumentRecord, getDocument, linkDocument } from "@/server/dal/documents";
import { notFound, runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";
import { uuid } from "./_util";
import { removeStoredFileIfUnused } from "./upload-core";

function refresh() {
  revalidatePath("/documents");
}

/** Removes the document record and its encrypted file. Receipts keep working: their expense just loses the image. */
export async function deleteDocumentAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid }).safeParse(input);
  if (!parsed.success) return fail("המסמך לא נמצא.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    const row = await deleteDocumentRecord(tenant, parsed.data.id);
    await removeStoredFileIfUnused(tenant, row.storageKey);
    refresh();
    if (row.entityType === "expense" && row.entityId) revalidatePath(`/receipts/${row.entityId}`);
    return ok();
  });
}

const linkSchema = z.object({
  id: uuid,
  entityType: z.enum(["provider", "expense", "claim", "approval", "payslip", "inquiry"]).nullable(),
  entityId: uuid.nullable(),
});

/** Attaches the document to an entity (or detaches it with nulls). */
export async function linkDocumentAction(input: z.input<typeof linkSchema>): Promise<ActionResult> {
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success || (parsed.data.entityType === null) !== (parsed.data.entityId === null)) return fail("הקישור לא תקין. אפשר לבחור שוב.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    const doc = await getDocument(tenant, parsed.data.id);
    if (!doc) throw notFound("המסמך");
    await linkDocument(tenant, parsed.data.id, parsed.data.entityType, parsed.data.entityId);
    refresh();
    return ok();
  });
}
