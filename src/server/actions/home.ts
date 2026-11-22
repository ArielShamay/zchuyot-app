"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { addDays, todayIso } from "@/lib/engines";
import { listNotifications, markNotificationRead, snoozeTask } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";
import { SNOOZE_COOKIE, parseSnoozeCookie, serializeSnoozeCookie } from "@/components/features/home/snooze";

const schema = z.object({ id: z.string().min(1).max(200) });

/**
 * "תזכיר לי מחר". Snoozes the underlying task (real DB snooze), marks the matching notification as read and remembers
 * the snooze on this device (cookie) so the card disappears until tomorrow. Notification-rule cards are computed live,
 * so the cookie is what hides them; there is no cross-device snooze store yet.
 */
export async function snoozeHomeActionAction(input: z.input<typeof schema>): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("לא הצלחנו לדחות את התזכורת. אפשר לנסות שוב.");
  const { id } = parsed.data;
  const { tenant } = await requireSession();
  const today = todayIso(new Date());
  const until = addDays(today, 1);
  return runAction(async () => {
    if (id.startsWith("task:")) {
      try {
        await snoozeTask(tenant, id.slice(5), until);
      } catch {
        // read-only helper or missing task: the device-level snooze below still applies
      }
    } else {
      const unread = await listNotifications(tenant, { unreadOnly: true, limit: 100 });
      for (const n of unread.filter((x) => x.dedupeKey === id)) await markNotificationRead(tenant, n.id);
    }
    const jar = await cookies();
    const map = parseSnoozeCookie(jar.get(SNOOZE_COOKIE)?.value, today);
    map[id] = until;
    jar.set(SNOOZE_COOKIE, serializeSnoozeCookie(map, today), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 3 });
    revalidatePath("/");
    revalidatePath("/notifications");
    return ok();
  });
}
