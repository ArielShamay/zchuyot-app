"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/dal/errors";
import { createFamilyMember, setFamilyMemberActive, updateFamilyMember } from "@/server/dal/profile";
import { requireSession } from "@/server/session";
import { isoDate, parseInput, uuid } from "./_util";

const RELATIONS = ["self", "spouse", "child", "parent", "sibling", "other"] as const;

function refresh() {
  revalidatePath("/family");
  revalidatePath("/receipts/new");
  revalidatePath("/rights");
}

export type FamilyMemberSummary = { id: string; name: string; relation: (typeof RELATIONS)[number] };

const memberSchema = z.object({
  name: z.string().trim().min(1, "כדאי להזין שם.").max(80, "השם ארוך מדי."),
  relation: z.enum(RELATIONS),
  birthDate: isoDate.nullish().transform((v) => v ?? null),
  /** -2..12 (negative / 0 = kindergartens); null = computed from the birth date. */
  schoolGradeOverride: z.number().int().min(-2).max(12).nullish().transform((v) => v ?? null),
});
export type FamilyMemberFormInput = z.input<typeof memberSchema>;

export async function createFamilyMemberAction(input: FamilyMemberFormInput): Promise<ActionResult<FamilyMemberSummary>> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const d = parseInput(memberSchema, input);
    const row = await createFamilyMember(tenant, { ...d, isActive: true });
    refresh();
    return ok({ id: row.id, name: row.name, relation: row.relation });
  });
}

export async function updateFamilyMemberAction(input: { id: string; values: FamilyMemberFormInput }): Promise<ActionResult> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const id = parseInput(uuid, input.id);
    const d = parseInput(memberSchema, input.values);
    await updateFamilyMember(tenant, id, d);
    refresh();
    return ok();
  });
}

export async function setFamilyMemberActiveAction(input: { id: string; isActive: boolean }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid, isActive: z.boolean() }).safeParse(input);
  if (!parsed.success) return fail("בן המשפחה לא נמצא.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await setFamilyMemberActive(tenant, parsed.data.id, parsed.data.isActive);
    refresh();
    return ok();
  });
}
