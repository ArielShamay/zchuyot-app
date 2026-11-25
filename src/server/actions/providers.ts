"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { DomainError, notFound, runAction } from "@/server/dal/errors";
import { createApproval, createProvider, deleteApproval, getApproval, setProviderActive, updateApproval, updateProvider } from "@/server/dal/providers";
import { recomputeExpectedRefunds } from "@/server/services/expectations";
import { confirmLearnedRate } from "@/server/services/learned-rate";
import { requireSession } from "@/server/session";
import { agorotSchema, isoDate, optText, parseInput, uuid } from "./_util";

const KINDS = ["therapist", "daycare", "afterschool", "camp", "clinic", "pharmacy", "supplier", "other"] as const;

function refresh(id?: string) {
  revalidatePath("/providers");
  if (id) revalidatePath(`/providers/${id}`);
  revalidatePath("/receipts");
}

/** Card shown after creating / editing, enough for pickers to add the provider without a reload. */
export type ProviderSummary = {
  id: string;
  name: string;
  kind: (typeof KINDS)[number];
  subcategory: string | null;
  entitlementId: string | null;
  chargesVat: boolean;
  pricePerUnitAgorot: number | null;
};

const providerSchema = z.object({
  name: z.string().trim().min(1, "כדאי לתת לספק שם.").max(120, "השם ארוך מדי."),
  kind: z.enum(KINDS),
  subcategory: optText(80),
  entitlementId: uuid.nullish().transform((v) => v ?? null),
  businessNumber: optText(20),
  pricePerUnitAgorot: agorotSchema.nullish().transform((v) => v ?? null),
  chargesVat: z.boolean(),
  phone: optText(40),
  email: optText(120),
  address: optText(200),
  notes: optText(1000),
});
export type ProviderFormInput = z.input<typeof providerSchema>;

const toSummary = (p: { id: string; name: string; kind: ProviderSummary["kind"]; subcategory: string | null; entitlementId: string | null; chargesVat: boolean; pricePerUnitAgorot: number | null }): ProviderSummary => ({
  id: p.id,
  name: p.name,
  kind: p.kind,
  subcategory: p.subcategory,
  entitlementId: p.entitlementId,
  chargesVat: p.chargesVat,
  pricePerUnitAgorot: p.pricePerUnitAgorot,
});

export async function createProviderAction(input: ProviderFormInput): Promise<ActionResult<ProviderSummary>> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const d = parseInput(providerSchema, input);
    const row = await createProvider(tenant, { ...d, isActive: true });
    refresh();
    return ok(toSummary(row));
  });
}

export async function updateProviderAction(input: { id: string; values: ProviderFormInput }): Promise<ActionResult<ProviderSummary>> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const id = parseInput(uuid, input.id);
    const d = parseInput(providerSchema, input.values);
    const row = await updateProvider(tenant, id, d);
    // Subcategory / VAT flag / default type affect the expected refund of existing receipts.
    await recomputeExpectedRefunds(tenant);
    refresh(id);
    return ok(toSummary(row));
  });
}

export async function setProviderActiveAction(input: { id: string; isActive: boolean }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid, isActive: z.boolean() }).safeParse(input);
  if (!parsed.success) return fail("הספק לא נמצא.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await setProviderActive(tenant, parsed.data.id, parsed.data.isActive);
    refresh(parsed.data.id);
    return ok();
  });
}

// ---------------- approvals (התחייבויות) ----------------

const approvalSchema = z
  .object({
    providerId: uuid,
    entitlementId: uuid,
    familyMemberId: uuid.nullish().transform((v) => v ?? null),
    approvalNumber: optText(60),
    issuedAt: isoDate.nullish().transform((v) => v ?? null),
    validUntil: isoDate.nullish().transform((v) => v ?? null),
    quotaUnits: z.number().int("המכסה צריכה להיות מספר שלם.").min(1, "המכסה צריכה להיות לפחות 1.").max(100_000).nullish().transform((v) => v ?? null),
    status: z.enum(["active", "expired", "renewed", "cancelled"]).default("active"),
    notes: optText(500),
  })
  .refine((v) => !v.issuedAt || !v.validUntil || v.issuedAt <= v.validUntil, { message: "תאריך הסיום צריך להיות אחרי תאריך ההתחלה." });
export type ApprovalFormInput = z.input<typeof approvalSchema>;

export async function createApprovalAction(input: ApprovalFormInput): Promise<ActionResult> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const d = parseInput(approvalSchema, input);
    await createApproval(tenant, { ...d, quotaAmountAgorot: null });
    await recomputeExpectedRefunds(tenant); // quotas feed the expected refund
    refresh(d.providerId);
    return ok();
  });
}

export async function updateApprovalAction(input: { id: string; values: ApprovalFormInput }): Promise<ActionResult> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const id = parseInput(uuid, input.id);
    const d = parseInput(approvalSchema, input.values);
    await updateApproval(tenant, id, d);
    await recomputeExpectedRefunds(tenant);
    refresh(d.providerId);
    return ok();
  });
}

export async function deleteApprovalAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid }).safeParse(input);
  if (!parsed.success) return fail("ההתחייבות לא נמצאה.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    const a = await getApproval(tenant, parsed.data.id);
    if (!a) throw notFound("ההתחייבות");
    await deleteApproval(tenant, a.id);
    await recomputeExpectedRefunds(tenant);
    refresh(a.providerId ?? undefined);
    return ok();
  });
}

/** Click the approval status and pick another one. */
export async function setApprovalStatusAction(input: { id: string; status: "active" | "expired" | "renewed" | "cancelled" }): Promise<ActionResult> {
  const parsed = z.object({ id: uuid, status: z.enum(["active", "expired", "renewed", "cancelled"]) }).safeParse(input);
  if (!parsed.success) return fail("ההתחייבות לא נמצאה.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    const a = await updateApproval(tenant, parsed.data.id, { status: parsed.data.status });
    await recomputeExpectedRefunds(tenant);
    refresh(a.providerId ?? undefined);
    return ok();
  });
}

// ---------------- learned rate ----------------

export async function confirmLearnedRateAction(input: { providerId: string; rateAgorot: number | null }): Promise<ActionResult> {
  const parsed = z.object({ providerId: uuid, rateAgorot: agorotSchema.nullable() }).safeParse(input);
  if (!parsed.success) return fail("הסכום לא תקין.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    if (parsed.data.rateAgorot !== null && parsed.data.rateAgorot <= 0) throw new DomainError("invalid", "הסכום צריך להיות גדול מאפס.");
    await confirmLearnedRate(tenant, parsed.data.providerId, parsed.data.rateAgorot);
    refresh(parsed.data.providerId);
    revalidatePath("/");
    return ok();
  });
}
