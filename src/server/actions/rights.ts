"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { createTask, getPublishedEntitlementByCode, listTasks, setHouseholdEntitlement } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";

const stateSchema = z.object({
  code: z.string().min(1).max(200),
  state: z.enum(["active", "to_check", "dismissed", "inactive"]),
  walletBalanceAgorot: z.number().int().min(0).nullable().optional(),
  walletYear: z.number().int().min(2000).max(2100).nullable().optional(),
});

/** Household status of an entitlement (using / to check / not relevant) with an optional annual wallet balance. */
export async function setHouseholdEntitlementAction(input: unknown): Promise<ActionResult<{ state: string }>> {
  const parsed = stateSchema.safeParse(input);
  if (!parsed.success) return fail("לא הצלחנו להבין את הבחירה. אפשר לנסות שוב.");
  const session = await requireSession();
  return runAction(async () => {
    const ent = await getPublishedEntitlementByCode(parsed.data.code);
    if (!ent) return fail("לא מצאנו את הזכות הזו בקטלוג.");
    const row = await setHouseholdEntitlement(session.tenant, ent.entitlement.id, {
      state: parsed.data.state,
      ...(parsed.data.walletBalanceAgorot !== undefined ? { walletBalanceAgorot: parsed.data.walletBalanceAgorot } : {}),
      ...(parsed.data.walletYear !== undefined ? { walletYear: parsed.data.walletYear } : {}),
    });
    revalidatePath("/rights");
    revalidatePath(`/rights/${parsed.data.code}`);
    revalidatePath("/money");
    return ok({ state: row.state });
  });
}

/** "התחל לעקוב": marks the entitlement as in use and opens a task to take the first step (once). */
export async function startTrackingAction(code: string): Promise<ActionResult<{ taskCreated: boolean }>> {
  if (typeof code !== "string" || code.length === 0 || code.length > 200) return fail("לא מצאנו את הזכות הזו.");
  const session = await requireSession();
  return runAction(async () => {
    const ent = await getPublishedEntitlementByCode(code);
    if (!ent) return fail("לא מצאנו את הזכות הזו בקטלוג.");
    const e = ent.entitlement;
    await setHouseholdEntitlement(session.tenant, e.id, { state: "active" });
    const open = await listTasks(session.tenant, { status: ["open", "snoozed"], relatedType: "entitlement", relatedId: e.id });
    let taskCreated = false;
    if (open.length === 0) {
      await createTask(session.tenant, {
        title: `לבדוק איך מגישים: ${e.nameHe}`,
        description: e.howToApplyHe || null,
        dueOn: null,
        status: "open",
        priority: "normal",
        relatedType: "entitlement",
        relatedId: e.id,
      });
      taskCreated = true;
    }
    revalidatePath("/rights");
    revalidatePath(`/rights/${code}`);
    revalidatePath("/tasks");
    return ok({ taskCreated });
  });
}
