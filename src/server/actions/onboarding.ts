"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { PROVIDER_KINDS } from "@/db/schema/domain-enums";
import { createFamilyMember, createProvider, deleteFamilyMember, deleteProvider } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { getEligibilityMap } from "@/server/services/eligibility";
import { requireSession } from "@/server/session";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const memberSchema = z.object({
  name: z.string().trim().min(1).max(80),
  relation: z.enum(["spouse", "child", "parent", "sibling", "other"]),
  birthDate: isoDate.nullable().optional(),
});

/** Quick-add of a family member (children with birth dates are the main use). */
export async function addFamilyMemberAction(input: unknown): Promise<ActionResult<{ id: string; name: string; birthDate: string | null; relation: string }>> {
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי להזין שם, ואם יש גם תאריך לידה תקין.");
  const session = await requireSession();
  return runAction(async () => {
    const row = await createFamilyMember(session.tenant, { name: parsed.data.name, relation: parsed.data.relation, birthDate: parsed.data.birthDate ?? null, isActive: true });
    revalidatePath("/family");
    revalidatePath("/rights");
    return ok({ id: row.id, name: row.name, birthDate: row.birthDate, relation: row.relation });
  });
}

export async function removeFamilyMemberAction(id: string): Promise<ActionResult<void>> {
  if (!z.string().uuid().safeParse(id).success) return fail("לא מצאנו את בן המשפחה.");
  const session = await requireSession();
  return runAction(async () => {
    await deleteFamilyMember(session.tenant, id);
    revalidatePath("/family");
    return ok();
  });
}

const providerSchema = z.object({ name: z.string().trim().min(1).max(120), kind: z.enum(PROVIDER_KINDS) });

export async function addProviderAction(input: unknown): Promise<ActionResult<{ id: string; name: string; kind: string }>> {
  const parsed = providerSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי להזין שם של ספק ולבחור סוג.");
  const session = await requireSession();
  return runAction(async () => {
    const row = await createProvider(session.tenant, { name: parsed.data.name, kind: parsed.data.kind, chargesVat: false, isActive: true });
    revalidatePath("/providers");
    return ok({ id: row.id, name: row.name, kind: row.kind });
  });
}

export async function removeProviderAction(id: string): Promise<ActionResult<void>> {
  if (!z.string().uuid().safeParse(id).success) return fail("לא מצאנו את הספק.");
  const session = await requireSession();
  return runAction(async () => {
    await deleteProvider(session.tenant, id);
    revalidatePath("/providers");
    return ok();
  });
}

/** "Found N entitlements that may be relevant": likely eligible plus worth checking (not those already in use). */
export async function countRelevantEntitlementsAction(): Promise<ActionResult<{ count: number }>> {
  const session = await requireSession();
  return runAction(async () => {
    const map = await getEligibilityMap(session.tenant);
    const count = map.filter((e) => e.result.status === "likely_eligible" || e.result.status === "needs_check").length;
    return ok({ count });
  });
}
