import { and, asc, eq, inArray, like, lte, or, sql } from "drizzle-orm";
import { claimTaskIdentity, claimTaskKey } from "@/lib/engines";
import { assertEntityRef, assertWrite, db, defined, first, pageOf, schema, type Executor, type Page, type TenantContext } from "./_shared";

const T = schema.tasks;
export type TaskRow = typeof T.$inferSelect;
export type TaskInput = Omit<typeof T.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt" | "completedAt" | "source" | "systemKey">;

export async function listTasks(
  ctx: TenantContext,
  f: Page & { status?: TaskRow["status"] | TaskRow["status"][]; dueOnOrBefore?: string; relatedType?: string; relatedId?: string } = {},
) {
  const conds = [eq(T.householdId, ctx.householdId)];
  if (f.status) conds.push(Array.isArray(f.status) ? inArray(T.status, f.status) : eq(T.status, f.status));
  if (f.dueOnOrBefore) conds.push(lte(T.dueOn, f.dueOnOrBefore));
  if (f.relatedType) conds.push(eq(T.relatedType, f.relatedType));
  if (f.relatedId) conds.push(eq(T.relatedId, f.relatedId));
  const { limit, offset } = pageOf(f);
  return db.select().from(T).where(and(...conds)).orderBy(sql`${T.dueOn} asc nulls last`, asc(T.createdAt)).limit(limit).offset(offset);
}

export async function getTask(ctx: TenantContext, id: string) {
  const rows = await db.select().from(T).where(and(eq(T.id, id), eq(T.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function createTask(ctx: TenantContext, input: TaskInput) {
  assertWrite(ctx);
  await assertEntityRef(db, ctx, input.relatedType, input.relatedId);
  const [row] = await db.insert(T).values({ ...input, householdId: ctx.householdId, source: "manual" }).returning();
  return row;
}

export async function updateTask(ctx: TenantContext, id: string, input: Partial<TaskInput>) {
  assertWrite(ctx);
  if (input.relatedType && input.relatedId) await assertEntityRef(db, ctx, input.relatedType, input.relatedId);
  const [row] = await db
    .update(T)
    .set({ ...defined(input), updatedAt: new Date() })
    .where(and(eq(T.id, id), eq(T.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "המשימה");
}

export async function completeTask(ctx: TenantContext, id: string, now: Date = new Date()) {
  assertWrite(ctx);
  const [row] = await db
    .update(T)
    .set({ status: "done", completedAt: now, updatedAt: now })
    .where(and(eq(T.id, id), eq(T.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "המשימה");
}

export async function reopenTask(ctx: TenantContext, id: string) {
  assertWrite(ctx);
  const [row] = await db
    .update(T)
    .set({ status: "open", completedAt: null, updatedAt: new Date() })
    .where(and(eq(T.id, id), eq(T.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "המשימה");
}

/** Snoozed tasks come back as "snoozed" with a new due date. */
export async function snoozeTask(ctx: TenantContext, id: string, until: string) {
  assertWrite(ctx);
  const [row] = await db
    .update(T)
    .set({ status: "snoozed", dueOn: until, updatedAt: new Date() })
    .where(and(eq(T.id, id), eq(T.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "המשימה");
}

/** Snoozed tasks whose new date has arrived become open again (daily job and when the list is opened). */
export async function reopenDueSnoozedTasks(ctx: TenantContext, today: string, ex: Executor = db): Promise<number> {
  const rows = await ex
    .update(T)
    .set({ status: "open", updatedAt: new Date() })
    .where(and(eq(T.householdId, ctx.householdId), eq(T.status, "snoozed"), lte(T.dueOn, today)))
    .returning({ id: T.id });
  return rows.length;
}

export async function deleteTask(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  const del = await db.delete(T).where(and(eq(T.id, id), eq(T.householdId, ctx.householdId))).returning({ id: T.id });
  first(del, "המשימה");
}

export type SystemTaskInput = {
  systemKey: string;
  title: string;
  description?: string | null;
  dueOn?: string | null;
  priority?: TaskRow["priority"];
  relatedType?: string | null;
  relatedId?: string | null;
};

export type UpsertSystemTaskOptions = {
  /** A previously completed task with this key becomes open again (a new occurrence, e.g. the claim needs completion again). */
  reopenIfDone?: boolean;
  /** Overwrite title/description/due date/priority of an existing open task (the caller owns the wording). Default: only backfill. */
  refresh?: boolean;
};

/**
 * Idempotent per (household, systemKey): there is at most ONE task per key.
 * - no row yet: created ({ created: true });
 * - an open/snoozed row exists (including a legacy dated `<key>:<date>` row): it is updated in place, never duplicated;
 *   the claim/entity link is always backfilled, wording only with `refresh`;
 * - only a completed row exists: left alone unless `reopenIfDone`.
 */
export async function upsertSystemTask(ctx: TenantContext, input: SystemTaskInput, opts: UpsertSystemTaskOptions = {}, ex: Executor = db): Promise<{ created: boolean }> {
  assertWrite(ctx);
  const escaped = input.systemKey.replace(/[\\%_]/g, "\\$&");
  const matches = await ex
    .select()
    .from(T)
    .where(and(eq(T.householdId, ctx.householdId), eq(T.source, "system"), or(eq(T.systemKey, input.systemKey), like(T.systemKey, `${escaped}:%`))))
    .orderBy(asc(T.createdAt), asc(T.id));
  const live = matches.find((m) => m.status !== "done");
  const now = new Date();
  if (live) {
    const patch: Partial<typeof T.$inferInsert> = { updatedAt: now };
    if (!live.relatedId && input.relatedId) {
      patch.relatedType = input.relatedType;
      patch.relatedId = input.relatedId;
    }
    if (opts.refresh) {
      Object.assign(patch, defined({ title: input.title, description: input.description, priority: input.priority }));
      if (live.status === "open" && input.dueOn) patch.dueOn = input.dueOn;
    } else {
      if (!live.description && input.description) patch.description = input.description;
      if (live.status === "open" && !live.dueOn && input.dueOn) patch.dueOn = input.dueOn;
    }
    await ex.update(T).set(patch).where(and(eq(T.id, live.id), eq(T.householdId, ctx.householdId)));
    return { created: false };
  }
  const exact = matches.find((m) => m.systemKey === input.systemKey);
  if (exact) {
    if (!opts.reopenIfDone) return { created: false };
    await ex
      .update(T)
      .set({ ...defined({ title: input.title, description: input.description, dueOn: input.dueOn, priority: input.priority, relatedType: input.relatedType, relatedId: input.relatedId }), status: "open", completedAt: null, updatedAt: now })
      .where(and(eq(T.id, exact.id), eq(T.householdId, ctx.householdId)));
    return { created: true };
  }
  const rows = await ex
    .insert(T)
    .values({ ...input, householdId: ctx.householdId, source: "system" })
    .onConflictDoNothing({ target: [T.householdId, T.systemKey] })
    .returning({ id: T.id });
  return { created: rows.length > 0 };
}

/** Text written by older versions with a relative time baked in ("לפני 226 ימים"): it goes stale the next day. */
const STALE_RELATIVE_TIME = /(לפני|בעוד) \d+ (יום|ימים)/;

const PRIORITY_RANK = { low: 0, normal: 1, high: 2 } as const;

/**
 * Cleanup for databases written by older versions: merges OPEN (or snoozed) automatic tasks that describe the same
 * (claim, reason) into the oldest one (earliest due date, highest priority, wording of the transition task), deletes the
 * extra system rows, and backfills the claim link (relatedType/relatedId) + canonical key on the survivor.
 * Manual tasks are never touched. Idempotent. Returns how many duplicates were removed and how many tasks were updated.
 */
export async function dedupeSystemTasks(ctx: TenantContext, ex: Executor = db): Promise<{ removed: number; updated: number }> {
  assertWrite(ctx);
  const rows = await ex
    .select()
    .from(T)
    .where(and(eq(T.householdId, ctx.householdId), eq(T.source, "system"), or(eq(T.status, "open"), eq(T.status, "snoozed"))))
    .orderBy(asc(T.createdAt), asc(T.id));
  const groups = new Map<string, { claimId: string; rows: TaskRow[] }>();
  let updated = 0;
  for (const r of rows) {
    const id = claimTaskIdentity(r.systemKey);
    if (!id) {
      // not a claim task: only drop a stale baked-in relative time; the next rule run writes the fresh text back
      if (r.description && STALE_RELATIVE_TIME.test(r.description)) {
        await ex.update(T).set({ description: null, updatedAt: new Date() }).where(and(eq(T.id, r.id), eq(T.householdId, ctx.householdId)));
        updated += 1;
      }
      continue;
    }
    const key = claimTaskKey(id.claimId, id.reason);
    const g = groups.get(key) ?? { claimId: id.claimId, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  let removed = 0;
  for (const [key, { claimId, rows: group }] of groups) {
    const keeper = group[0];
    const losers = group.slice(1);
    // the claim may have been deleted: a dangling link would only produce a broken "לבקשה" button
    const claimExists = (await ex.select({ id: schema.claims.id }).from(schema.claims).where(and(eq(schema.claims.id, claimId), eq(schema.claims.householdId, ctx.householdId))).limit(1)).length > 0;
    if (losers.length > 0) {
      await ex.delete(T).where(and(eq(T.householdId, ctx.householdId), eq(T.source, "system"), inArray(T.id, losers.map((l) => l.id))));
      removed += losers.length;
    }
    const patch: Partial<typeof T.$inferInsert> = {};
    const wording = group.find((g) => g.systemKey?.startsWith("claim:")) ?? keeper;
    if (wording.id !== keeper.id) patch.title = wording.title;
    const fresh = (d: string | null) => (d && !STALE_RELATIVE_TIME.test(d) ? d : null);
    const description = fresh(keeper.description) ?? group.map((g) => fresh(g.description)).find(Boolean) ?? null;
    if (description !== keeper.description) patch.description = description;
    const dues = group.map((g) => g.dueOn).filter((d): d is string => !!d).sort();
    if (keeper.status === "open" && dues[0] && dues[0] !== keeper.dueOn) patch.dueOn = dues[0];
    const top = group.reduce((p, g) => (PRIORITY_RANK[g.priority] > PRIORITY_RANK[p] ? g.priority : p), keeper.priority);
    if (top !== keeper.priority) patch.priority = top;
    if (claimExists && (keeper.relatedType !== "claim" || keeper.relatedId !== claimId)) {
      patch.relatedType = "claim";
      patch.relatedId = claimId;
    }
    if (keeper.systemKey !== key) {
      const clash = await ex.select({ id: T.id }).from(T).where(and(eq(T.householdId, ctx.householdId), eq(T.systemKey, key))).limit(1);
      if (clash.length === 0) patch.systemKey = key;
    }
    if (Object.keys(patch).length > 0) {
      await ex.update(T).set({ ...patch, updatedAt: new Date() }).where(and(eq(T.id, keeper.id), eq(T.householdId, ctx.householdId)));
      updated += 1;
    }
  }
  return { removed, updated };
}

/** Marks open/snoozed system tasks whose key starts with the prefix as done (e.g. after a claim moves on). */
export async function resolveSystemTasks(ctx: TenantContext, systemKeyPrefix: string, ex: Executor = db, now: Date = new Date()): Promise<number> {
  assertWrite(ctx);
  const rows = await ex
    .update(T)
    .set({ status: "done", completedAt: now, updatedAt: now })
    .where(
      and(
        eq(T.householdId, ctx.householdId),
        eq(T.source, "system"),
        or(eq(T.status, "open"), eq(T.status, "snoozed")),
        like(T.systemKey, `${systemKeyPrefix.replace(/[\\%_]/g, "\\$&")}%`),
      ),
    )
    .returning({ id: T.id });
  return rows.length;
}
