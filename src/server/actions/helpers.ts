"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { acceptInvitation, createInvitation, removeMember, revokeInvitation, updateMemberRole } from "@/server/dal";
import { discardPristineHouseholds } from "@/server/dal/household-delete";
import { runAction } from "@/server/dal/errors";
import { sendEmail } from "@/server/notify";
import { getSession, requireSession } from "@/server/session";
import { DEMO_FEATURE_LOCKED, isDemoUser } from "@/server/demo";

const BAD = "משהו בפרטים לא תקין. אפשר לבדוק ולנסות שוב.";

function refresh() {
  revalidatePath("/settings/helpers");
}

const ROLE_HE = { helper_edit: "יכול לערוך", helper_view: "צפייה בלבד" } as const;

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("כתובת המייל לא נראית תקינה."),
  role: z.enum(["helper_edit", "helper_view"]),
});

/**
 * Owner invites a helper by e-mail. The raw token is only ever e-mailed (dev: written to the server log / data/dev-mail.log);
 * it is returned to the owner only when the e-mail could not be sent, so they can pass the link on themselves.
 */
export async function inviteHelperAction(input: z.input<typeof inviteSchema>): Promise<ActionResult<{ emailSent: boolean; link?: string }>> {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { tenant, user, isDemo } = await requireSession();
  if (isDemo) return fail(DEMO_FEATURE_LOCKED);
  return runAction(async () => {
    const { invitation, token } = await createInvitation(tenant, parsed.data);
    const baseUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const path = `/invite?token=${token}`;
    const sent = await sendEmail(
      invitation.email,
      {
        kind: "invitation",
        title: "הוזמנת לעזור במעקב ההחזרים ב״זכויות״",
        body: `${user.name} הזמין/ה אותך להצטרף כמלווה (${ROLE_HE[parsed.data.role]}). הקישור תקף 7 ימים. אם לא ציפית להזמנה, אפשר להתעלם מהמייל.`,
        url: path,
      },
      { baseUrl },
    );
    refresh();
    return ok(sent.ok ? { emailSent: true } : { emailSent: false, link: `${baseUrl}${path}` });
  });
}

export async function revokeInvitationAction(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await revokeInvitation(tenant, id);
    refresh();
    return ok();
  });
}

const roleSchema = z.object({ membershipId: z.uuid(), role: z.enum(["owner", "helper_edit", "helper_view"]) });

export async function changeMemberRoleAction(input: z.input<typeof roleSchema>): Promise<ActionResult> {
  const parsed = roleSchema.safeParse(input);
  if (!parsed.success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await updateMemberRole(tenant, parsed.data.membershipId, parsed.data.role);
    refresh();
    return ok();
  });
}

export async function removeMemberAction(membershipId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(membershipId).success) return fail(BAD);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await removeMember(tenant, membershipId);
    refresh();
    return ok();
  });
}

/**
 * Invitation acceptance (the /invite page). Requires a signed-in user whose e-mail matches the invitation (checked by
 * the DAL). Afterwards the user's empty auto-created personal household is discarded, so the shared household becomes
 * their only (primary) one.
 */
export async function acceptInvitationAction(token: string): Promise<ActionResult> {
  if (!/^[0-9a-f]{64}$/.test(token)) return fail("הקישור להזמנה לא תקין. אפשר לבקש הזמנה חדשה.");
  const session = await getSession();
  if (!session) return fail("צריך להתחבר כדי לקבל את ההזמנה.");
  if (isDemoUser(session.user)) return fail(DEMO_FEATURE_LOCKED);
  return runAction(async () => {
    const membership = await acceptInvitation({ id: session.user.id, email: session.user.email }, token);
    await discardPristineHouseholds(session.user.id, membership.householdId);
    revalidatePath("/", "layout");
    return ok();
  });
}
