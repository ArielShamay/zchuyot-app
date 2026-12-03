import { eq } from "drizzle-orm";
import { db, schema, type TenantContext } from "./_shared";

/**
 * Full export of the caller's household (every tenant table, filtered by household_id) plus the caller's own
 * notifications. Any member may export what they can already read. Secrets (invitation token hashes, push keys,
 * storage keys, auth data) are never part of the export.
 */
const HOUSEHOLD_TABLES = {
  eligibilityProfiles: schema.eligibilityProfiles,
  familyMembers: schema.familyMembers,
  providers: schema.providers,
  approvals: schema.approvals,
  expenses: schema.expenses,
  documents: schema.documents,
  claims: schema.claims,
  claimExpenses: schema.claimExpenses,
  claimStatusEvents: schema.claimStatusEvents,
  payslips: schema.payslips,
  payslipLines: schema.payslipLines,
  payments: schema.payments,
  paymentAllocations: schema.paymentAllocations,
  inquiries: schema.inquiries,
  tasks: schema.tasks,
  taskEvents: schema.taskEvents,
  householdEntitlements: schema.householdEntitlements,
  auditLog: schema.auditLog,
} as const;

export type ExportTableName = keyof typeof HOUSEHOLD_TABLES | "notifications";
export type ExportRow = Record<string, unknown>;
export type ExportDocument = { id: string; originalName: string | null; mime: string; storageKey: string; encrypted: boolean };
export type HouseholdExport = {
  exportedAt: string;
  tables: Record<ExportTableName, ExportRow[]>;
  /** Needed by the route to stream decrypted files; storageKey is stripped from `tables.documents`. */
  documents: ExportDocument[];
};

const SENSITIVE_KEYS = new Set(["storageKey", "ocrRaw"]);

/** Drops sensitive keys at any depth (the audit log keeps whole rows in before / after). */
function scrub(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !SENSITIVE_KEYS.has(k)).map(([k, x]) => [k, scrub(x)]));
  }
  return v;
}

function clean(rows: ExportRow[]): ExportRow[] {
  return rows.map((r) => scrub(r) as ExportRow);
}

/** Tables only the household owner exports (the audit log records invitations, roles and other owner-only details). */
const OWNER_ONLY = new Set<string>(["auditLog"]);

export async function exportHouseholdData(ctx: TenantContext, now: Date = new Date()): Promise<HouseholdExport> {
  const tables = {} as Record<ExportTableName, ExportRow[]>;
  for (const [name, table] of Object.entries(HOUSEHOLD_TABLES)) {
    if (OWNER_ONLY.has(name) && ctx.role !== "owner") {
      tables[name as ExportTableName] = [];
      continue;
    }
    const t = table as unknown as { householdId: never };
    const rows = (await db.select().from(table as never).where(eq(t.householdId, ctx.householdId))) as ExportRow[];
    tables[name as ExportTableName] = clean(rows);
  }
  const notifs = (await db.select().from(schema.notifications).where(eq(schema.notifications.householdId, ctx.householdId))) as ExportRow[];
  tables.notifications = notifs.filter((n) => n.userId === ctx.userId);
  const docs = (await db.select().from(schema.documents).where(eq(schema.documents.householdId, ctx.householdId))) as {
    id: string;
    originalName: string | null;
    mime: string;
    storageKey: string;
    encrypted: boolean;
  }[];
  return {
    exportedAt: now.toISOString(),
    tables,
    documents: docs.map((d) => ({ id: d.id, originalName: d.originalName, mime: d.mime, storageKey: d.storageKey, encrypted: d.encrypted })),
  };
}
