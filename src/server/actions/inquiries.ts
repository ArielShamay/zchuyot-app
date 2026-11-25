"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { createInquiry, deleteInquiry, updateInquiry } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { momentForDay } from "@/lib/engines";
import { requireSession } from "@/server/session";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z.object({
  id: z.uuid().optional(),
  claimId: z.uuid().nullable(),
  topic: z.string().trim().min(1).max(200),
  channel: z.enum(["phone", "email", "visit", "personal_area"]),
  on: isoDate,
  contactName: z.string().trim().max(120),
  summary: z.string().trim().max(2000),
  followUpOn: isoDate.nullable(),
});

function refresh(claimId: string | null) {
  revalidatePath("/tasks");
  revalidatePath("/");
  if (claimId) revalidatePath(`/claims/${claimId}`);
}

/** Creates (no id) or updates an inquiry (a logged call / contact with the Ministry). */
export async function saveInquiryAction(input: z.input<typeof schema>): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("חסר נושא או שהתאריך לא תקין. אפשר להשלים ולנסות שוב.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const values = {
      claimId: d.claimId,
      topic: d.topic,
      channel: d.channel,
      occurredAt: momentForDay(d.on),
      contactName: d.contactName || null,
      summary: d.summary || null,
      followUpOn: d.followUpOn,
    };
    if (d.id) await updateInquiry(tenant, d.id, values);
    else await createInquiry(tenant, values);
    refresh(d.claimId);
    return ok();
  });
}

export async function deleteInquiryAction(input: { id: string; claimId?: string | null }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid(), claimId: z.uuid().nullish() }).safeParse(input);
  if (!parsed.success) return fail("לא הצלחנו למצוא את הבירור.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await deleteInquiry(tenant, parsed.data.id);
    refresh(parsed.data.claimId ?? null);
    return ok();
  });
}
