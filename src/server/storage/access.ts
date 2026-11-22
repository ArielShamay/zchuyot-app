import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";

export type AccessibleDocument = { storageKey: string; mime: string; originalName: string | null };

/**
 * Authorization seam for file downloads. Signature is stable: the domain DAL may replace the body
 * (or re-export its own implementation) as long as it keeps `(ctx, documentId) => Promise<... | null>`.
 * Returns null when the document does not exist OR belongs to another household (never reveal which).
 *
 * NOTE: this is a deliberate, single household-scoped lookup kept here so the download route works
 * before the documents DAL lands. Swap for the DAL function when it exists.
 */
export async function canAccessDocument(ctx: TenantContext, documentId: string): Promise<AccessibleDocument | null> {
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return null;
  const [row] = await db
    .select({
      storageKey: schema.documents.storageKey,
      mime: schema.documents.mime,
      originalName: schema.documents.originalName,
    })
    .from(schema.documents)
    .where(and(eq(schema.documents.id, documentId), eq(schema.documents.householdId, ctx.householdId)))
    .limit(1);
  return row ?? null;
}
