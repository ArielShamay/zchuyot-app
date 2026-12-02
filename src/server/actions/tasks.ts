"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { addDays, todayIso } from "@/lib/engines";
import { addTaskNote, completeTask, createTask, deleteTask, getTask, listTaskEvents, reopenTask, snoozeTask, updateTask } from "@/server/dal";
import { conflict, notFound, runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const BAD = "משהו בפרטים לא תקין. אפשר לבדוק ולנסות שוב.";

/** Things a task can be linked to from the screens. */
const RELATED_TYPES = ["claim", "expense", "provider", "family_member", "inquiry"] as const;

function refresh(related?: { type: string | null; id: string | null }) {
  revalidatePath("/tasks");
  revalidatePath("/");
  if (related?.type && related.id) {
    const base = { claim: "/claims", expense: "/receipts", provider: "/providers", family_member: "/family" }[related.type];
    if (base) revalidatePath(related.type === "family_member" ? base : `${base}/${related.id}`);
  }
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullish(),
  dueOn: isoDate.nullable(),
  estimatedMinutes: z.number().int().min(1).max(60 * 24 * 7).nullish(),
  priority: z.enum(["low", "normal", "high"]),
  relatedType: z.enum(RELATED_TYPES).nullish(),
  relatedId: z.uuid().nullish(),
});

export async function createTaskAction(input: z.input<typeof createSchema>): Promise<ActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לתת למשימה שם קצר.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  const related = d.relatedType && d.relatedId ? { type: d.relatedType, id: d.relatedId } : null;
  return runAction(async () => {
    await createTask(tenant, {
      title: d.title,
      description: d.description || null,
      dueOn: d.dueOn,
      estimatedMinutes: d.estimatedMinutes ?? null,
      priority: d.priority,
      status: "open",
      relatedType: related?.type ?? null,
      relatedId: related?.id ?? null,
    });
    refresh(related ?? undefined);
    return ok();
  });
}

const updateSchema = createSchema.omit({ relatedType: true, relatedId: true }).extend({ id: z.uuid() });

export async function updateTaskAction(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לתת למשימה שם קצר.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t = await updateTask(tenant, d.id, {
      title: d.title,
      description: d.description || null,
      dueOn: d.dueOn,
      estimatedMinutes: d.estimatedMinutes ?? null,
      priority: d.priority,
    });
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}

const idSchema = z.object({ id: z.uuid() });

export async function completeTaskAction(input: { id: string }): Promise<ActionResult> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t = await completeTask(tenant, p.data.id);
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}

export async function reopenTaskAction(input: { id: string }): Promise<ActionResult> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t = await reopenTask(tenant, p.data.id);
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}

export async function snoozeTaskAction(input: { id: string; until: string }): Promise<ActionResult> {
  const p = idSchema.extend({ until: isoDate }).safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t = await snoozeTask(tenant, p.data.id, p.data.until);
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}

/** Click the task status and pick another one. "snoozed" postpones to tomorrow (a date can be picked with "תזכיר לי"). */
export async function setTaskStatusAction(input: { id: string; to: "open" | "done" | "snoozed" }): Promise<ActionResult> {
  const p = idSchema.extend({ to: z.enum(["open", "done", "snoozed"]) }).safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t =
      p.data.to === "done"
        ? await completeTask(tenant, p.data.id)
        : p.data.to === "open"
          ? await reopenTask(tenant, p.data.id)
          : await snoozeTask(tenant, p.data.id, addDays(todayIso(new Date()), 1));
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}

/** A free-text update on a task; it goes into the task history with the date and time. */
export async function addTaskNoteAction(input: { id: string; note: string }): Promise<ActionResult> {
  const p = idSchema.extend({ note: z.string().trim().min(1).max(2000) }).safeParse(input);
  if (!p.success) return fail("כדאי לכתוב מה התעדכן.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await addTaskNote(tenant, p.data.id, p.data.note);
    const t = await getTask(tenant, p.data.id);
    refresh(t ? { type: t.relatedType, id: t.relatedId } : undefined);
    return ok();
  });
}

export type TaskHistoryItem = {
  id: string;
  kind: string;
  note: string | null;
  changes: Record<string, [unknown, unknown]> | null;
  /** ISO timestamp */
  at: string;
  actorName: string | null;
};

/** The history of one task (newest first), loaded when the task is opened. */
export async function getTaskHistoryAction(input: { id: string }): Promise<ActionResult<TaskHistoryItem[]>> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const rows = await listTaskEvents(tenant, p.data.id);
    return ok(rows.map((r) => ({ id: r.id, kind: r.kind, note: r.note, changes: r.changes, at: r.at.toISOString(), actorName: r.actorName })));
  });
}

/** Manual tasks only; system tasks resolve themselves (or can be marked done). */
export async function deleteTaskAction(input: { id: string }): Promise<ActionResult> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const t = await getTask(tenant, p.data.id);
    if (!t) throw notFound("המשימה");
    if (t.source === "system") throw conflict("משימה אוטומטית אי אפשר למחוק. אפשר לסמן אותה כבוצעה.");
    await deleteTask(tenant, p.data.id);
    refresh({ type: t.relatedType, id: t.relatedId });
    return ok();
  });
}
