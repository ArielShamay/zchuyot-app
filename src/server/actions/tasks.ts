"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { completeTask, createTask, deleteTask, getTask, reopenTask, snoozeTask } from "@/server/dal";
import { conflict, notFound, runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const BAD = "משהו בפרטים לא תקין. אפשר לבדוק ולנסות שוב.";

function refresh() {
  revalidatePath("/tasks");
}

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueOn: isoDate.nullable(),
  priority: z.enum(["low", "normal", "high"]),
  claimId: z.uuid().nullable(),
});

export async function createTaskAction(input: z.input<typeof createSchema>): Promise<ActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לתת למשימה שם קצר.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    await createTask(tenant, {
      title: d.title,
      dueOn: d.dueOn,
      priority: d.priority,
      status: "open",
      relatedType: d.claimId ? "claim" : null,
      relatedId: d.claimId,
    });
    refresh();
    return ok();
  });
}

const idSchema = z.object({ id: z.uuid() });

export async function completeTaskAction(input: { id: string }): Promise<ActionResult> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await completeTask(tenant, p.data.id);
    refresh();
    return ok();
  });
}

export async function reopenTaskAction(input: { id: string }): Promise<ActionResult> {
  const p = idSchema.safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await reopenTask(tenant, p.data.id);
    refresh();
    return ok();
  });
}

export async function snoozeTaskAction(input: { id: string; until: string }): Promise<ActionResult> {
  const p = idSchema.extend({ until: isoDate }).safeParse(input);
  if (!p.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await snoozeTask(tenant, p.data.id, p.data.until);
    refresh();
    return ok();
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
    refresh();
    return ok();
  });
}
