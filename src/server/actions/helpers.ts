"use server";

import { bump, INVITE_LIMIT } from "@/server/rate-limit";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { APP_NAME } from "@/config/app";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { acceptInvitation, createInvitation, removeMember, revokeInvitation, updateMemberRole } from "@/server/dal";
import { discardPristineHouseholds } from "@/server/dal/household-delete";
import { runAction } from "@/server/dal/errors";
import { sendEmail } from "@/server/notify";
import { getSession, requireSession } from "@/server/session";
import { DEMO_FEATURE_LOCKED, isDemoUser } from "@/server/demo";
import { isInviteLinkOnly } from "@/server/auth-mode";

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
 * Owner invites a helper. Normally the raw token is only ever e-mailed (dev: written to the server log /
 * data/dev-mail.log) and returned to the owner only when the e-mail could not be sent. In link-only mode
 * (isInviteLinkOnly) no e-mail is attempted and the owner gets the link to pass on themselves. Either way the link only
 * works for a signed-in user with the invited address.
 */
export async function inviteHelperAction(input: z.input<typeof inviteSchema>): Promise<ActionResult<{ emailSent: boolean; link?: string }>> {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? BAD);
  const { tenant, user, isDemo } = await requireSession();
  if (isDemo) return fail(DEMO_FEATURE_LOCKED);
  // Invitations can send e-mail on our behalf: a daily cap per inviter stops anyone using them as a spam relay.
  const { count } = await bump(`invite:${user.id}`, INVITE_LIMIT.windowMs);
  if (count > INVITE_LIMIT.max) return fail("שלחת היום הרבה הזמנות. אפשר להמשיך מחר.");
  return runAction(async () => {
    const { invitation, token } = await createInvitation(tenant, parsed.data);
    const baseUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const path = `/invite?token=${token}`;
    if (isInviteLinkOnly()) {
      refresh();
      return ok({ emailSent: false, link: `${baseUrl}${path}` });
    }
    const sent = await sendEmail(
      invitation.email,
      {
        kind: "invitation",
        title: `הוזמנת לעזור במעקב ההחזרים ב״${APP_NAME}״`,
        body: `${user.name.slice(0, 60)} הזמין/ה אותך להצטרף כמלווה (${ROLE_HE[parsed.data.role]}). הקישור תקף 7 ימים. אם לא ציפית להזמנה, אפשר להתעלם מהמייל.`,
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
  // The invitation is bound to an e-mail address: only an account that proved it owns that address may accept it.
  if (!session.user.emailVerified) return fail("צריך לאמת את כתובת המייל לפני שמקבלים הזמנה.");
  return runAction(async () => {
    const membership = await acceptInvitation({ id: session.user.id, email: session.user.email }, token);
    await discardPristineHouseholds(session.user.id, membership.householdId);
    revalidatePath("/", "layout");
    return ok();
  });
}
