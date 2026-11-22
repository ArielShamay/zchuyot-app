import fs from "node:fs";
import path from "node:path";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema, type Db } from "@/db";

/**
 * Platform-level audit trail for admin actions, stored in `platform_audit_log` (non-tenant; the per-household
 * `audit_log` cannot hold platform actions). `before` / `after` live inside the `details` jsonb column.
 * Pass `executor` (a transaction handle) to write inside a running transaction: PGlite is single-connection, so
 * using the global `db` from inside `db.transaction(...)` would deadlock.
 */
export type AdminAuditEntry = {
  at: string;
  actorUserId: string;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before?: unknown;
  after?: unknown;
};

/** Directory for the file-based admin artifacts (source-check status/logs, legacy audit file). */
export function adminDataDir(): string {
  return process.env.ZCHUYOT_ADMIN_DATA_DIR ?? path.join(process.cwd(), "data");
}

type Executor = Pick<Db, "insert" | "select" | "update">;

export async function appendAdminAudit(e: Omit<AdminAuditEntry, "at"> & { at?: string }, executor: Executor = db): Promise<void> {
  const details: Record<string, unknown> = {};
  if (e.before !== undefined) details.before = e.before;
  if (e.after !== undefined) details.after = e.after;
  await executor.insert(schema.platformAuditLog).values({
    actorUserId: e.actorUserId,
    actorRole: e.actorRole ?? null,
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    details: Object.keys(details).length ? details : null,
    ...(e.at ? { at: new Date(e.at) } : {}),
  });
}

/** Newest first. */
export async function readAdminAudit(
  f: { entityType?: string; entityId?: string; action?: string; limit?: number } = {},
  executor: Executor = db,
): Promise<AdminAuditEntry[]> {
  const A = schema.platformAuditLog;
  const conds = [
    f.entityType ? eq(A.entityType, f.entityType) : undefined,
    f.entityId ? eq(A.entityId, f.entityId) : undefined,
    f.action ? eq(A.action, f.action) : undefined,
  ].filter((c) => c !== undefined);
  const rows = await executor
    .select()
    .from(A)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(A.at), desc(A.id))
    .limit(f.limit ?? 200);
  return rows.map((r) => ({
    at: r.at.toISOString(),
    actorUserId: r.actorUserId,
    actorRole: r.actorRole,
    action: r.action,
    entityType: r.entityType,
    entityId: r.entityId,
    before: r.details?.before,
    after: r.details?.after,
  }));
}

/**
 * One-time import of the former file-based trail (data/admin-audit.jsonl). Idempotent: the file is renamed to
 * `admin-audit.jsonl.imported` afterwards. Also back-fills `entitlements.verified_by/at` from the last
 * `entitlement.verify` entry of every currently-verified entitlement that has none. Malformed lines are skipped.
 */
export async function importLegacyAdminAudit(executor: Db = db): Promise<{ imported: number; backfilled: number }> {
  const file = path.join(adminDataDir(), "admin-audit.jsonl");
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return { imported: 0, backfilled: 0 };
  }
  const entries: AdminAuditEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as AdminAuditEntry;
      if (typeof e.actorUserId === "string" && typeof e.action === "string" && typeof e.entityType === "string") entries.push(e);
    } catch {
      /* skip */
    }
  }
  let backfilled = 0;
  await executor.transaction(async (tx) => {
    for (const e of entries) {
      const at = new Date(e.at);
      await appendAdminAudit({ ...e, entityId: e.entityId ?? null, at: Number.isNaN(at.getTime()) ? undefined : at.toISOString() }, tx as unknown as Executor);
    }
    // Chronological: the last verify/unverify per code wins.
    const last = new Map<string, AdminAuditEntry>();
    for (const e of entries) {
      if (e.entityType === "entitlement" && e.entityId && (e.action === "entitlement.verify" || e.action === "entitlement.unverify")) last.set(e.entityId, e);
    }
    const EN = schema.entitlements;
    for (const [code, e] of last) {
      if (e.action !== "entitlement.verify") continue;
      const user = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, e.actorUserId)).limit(1);
      if (!user[0]) continue;
      const res = await tx
        .update(EN)
        .set({ verifiedBy: e.actorUserId, verifiedAt: new Date(e.at) })
        .where(and(eq(EN.code, code), eq(EN.verified, true), isNull(EN.verifiedBy)))
        .returning({ id: EN.id });
      backfilled += res.length;
    }
  });
  fs.renameSync(file, `${file}.imported`);
  return { imported: entries.length, backfilled };
}
