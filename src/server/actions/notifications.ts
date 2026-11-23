"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/env";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import {
  addPushSubscription,
  listPushSubscriptions,
  markAllNotificationsRead,
  markNotificationRead,
  removePushSubscription,
  upsertNotificationPrefs,
} from "@/server/dal";
import { isAllowedPushEndpoint } from "@/server/notify/push-endpoint";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";
import { DEMO_FEATURE_LOCKED } from "@/server/demo";

function refresh() {
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function markNotificationReadAction(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail("ההתראה לא נמצאה.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await markNotificationRead(tenant, id);
    refresh();
    return ok();
  });
}

export async function markAllNotificationsReadAction(): Promise<ActionResult<{ count: number }>> {
  const { tenant } = await requireSession();
  return runAction(async () => {
    const count = await markAllNotificationsRead(tenant);
    refresh();
    return ok({ count });
  });
}

// ---------------- push ----------------

/** The VAPID public key is not a secret; it is exposed through this action instead of a NEXT_PUBLIC variable. */
export async function getVapidPublicKeyAction(): Promise<ActionResult<{ key: string | null }>> {
  await requireSession();
  return ok({ key: env.VAPID_PUBLIC_KEY ?? null });
}

const subSchema = z.object({
  endpoint: z.url().max(1000).refine(isAllowedPushEndpoint, "invalid_push_endpoint"),
  p256dh: z.string().min(10).max(300),
  auth: z.string().min(10).max(100),
  userAgent: z.string().max(300).nullish(),
});

export async function subscribePushAction(input: z.input<typeof subSchema>): Promise<ActionResult> {
  const parsed = subSchema.safeParse(input);
  if (!parsed.success) return fail("לא הצלחנו לרשום את המכשיר להתראות. אפשר לנסות שוב.");
  const { tenant, isDemo } = await requireSession();
  if (isDemo) return fail(DEMO_FEATURE_LOCKED);
  return runAction(async () => {
    await addPushSubscription(tenant, { ...parsed.data, userAgent: parsed.data.userAgent ?? null });
    return ok();
  });
}

export async function unsubscribePushAction(endpoint: string): Promise<ActionResult> {
  if (!z.url().max(1000).safeParse(endpoint).success) return fail("המכשיר לא נמצא.");
  const { tenant } = await requireSession();
  return runAction(async () => {
    await removePushSubscription(tenant, endpoint);
    return ok();
  });
}

export async function listMyPushEndpointsAction(): Promise<ActionResult<{ endpoints: string[] }>> {
  const { tenant } = await requireSession();
  return runAction(async () => ok({ endpoints: (await listPushSubscriptions(tenant)).map((s) => s.endpoint) }));
}

// ---------------- preferences ----------------

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "השעה לא תקינה.");
const prefsSchema = z.object({
  channels: z.array(z.enum(["email", "push"])).max(2),
  quietHoursStart: time,
  quietHoursEnd: time,
  submissionDay: z.number().int().min(1).max(28),
  mutedKinds: z.array(z.string().min(1).max(60)).max(50),
});
export type NotificationPrefsFormInput = z.input<typeof prefsSchema>;

/** `in_app` is always on and always stored first. */
export async function saveNotificationPrefsAction(input: NotificationPrefsFormInput): Promise<ActionResult> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "חלק מההגדרות לא תקינות. אפשר לבדוק ולנסות שוב.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    await upsertNotificationPrefs(tenant, {
      channels: ["in_app", ...new Set(d.channels)],
      quietHoursStart: `${d.quietHoursStart}:00`,
      quietHoursEnd: `${d.quietHoursEnd}:00`,
      submissionDay: d.submissionDay,
      mutedKinds: [...new Set(d.mutedKinds)],
    });
    revalidatePath("/settings/notifications");
    return ok();
  });
}
