"use server";

import { bump, resetLimit, REAUTH_LIMIT } from "@/server/rate-limit";
import { accountDeletionBlocker } from "@/server/dal/household-delete";

import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { runAction } from "@/server/dal/errors";
import { deleteAccount, deleteHousehold } from "@/server/dal/household-delete";
import { getStorage } from "@/server/storage";
import { hasPassword, isRecentLogin, sendReauthOtp, verifyReauth } from "@/server/services/reauth";
import { isGoogleOnly } from "@/server/auth-mode";
import { requireSession } from "@/server/session";
import { DEMO_ACCOUNT_LOCKED } from "@/server/demo";
import { DELETE_CONFIRM_WORD } from "@/components/features/settings/constants";

/** `confirm` = the typed word. `password` (users with a password) or `otp` (passwordless users, see sendReauthOtpAction) = re-authentication. */
const confirmSchema = z.object({ confirm: z.string(), password: z.string().max(200).optional(), otp: z.string().max(12).optional() });

const REAUTH_MESSAGES = {
  password_required: "כדי למחוק צריך להזין גם את הסיסמה הנוכחית.",
  otp_required: "כדי למחוק צריך להזין גם את הקוד שנשלח אליך במייל.",
  wrong_password: "הסיסמה לא נכונה. אפשר לנסות שוב.",
  wrong_otp: "הקוד לא נכון או שפג תוקפו. אפשר לבקש קוד חדש.",
  recent_login_required: "כדי למחוק צריך קודם להיכנס שוב עם Google (לאבטחה).",
} as const;

async function reauthFailure(
  user: { id: string; email: string },
  input: { password?: string; otp?: string },
  sessionCreatedAt: Date | undefined,
): Promise<string | null> {
  const key = `reauth:${user.id}`;
  // Brute-force guard: a hijacked session must not be able to guess the current password / code without limit.
  // The attempt is counted atomically BEFORE checking, so parallel requests cannot all slip past the limit.
  const { count } = await bump(key, REAUTH_LIMIT.windowMs);
  if (count > REAUTH_LIMIT.max) return "היו יותר מדי ניסיונות. אפשר לנסות שוב בעוד רבע שעה.";
  const r = await verifyReauth(user, input, { googleOnly: isGoogleOnly(), sessionCreatedAt });
  if (r.ok) {
    await resetLimit(key);
    return null;
  }
  return REAUTH_MESSAGES[r.reason];
}

const lastOtpSentAt = new Map<string, number>();

/**
 * Which credential the delete form must ask for: the current password, a fresh e-mail code, or (Google-only mode) a
 * fresh Google sign-in (`fresh` = the current session already is one).
 */
export async function getReauthMethodAction(): Promise<ActionResult<{ method: "password" | "otp" | "google"; fresh?: boolean }>> {
  const { user, sessionCreatedAt } = await requireSession();
  if (await hasPassword(user.id)) return ok({ method: "password" });
  if (isGoogleOnly()) return ok({ method: "google", fresh: isRecentLogin(sessionCreatedAt) });
  return ok({ method: "otp" });
}

/** Sends a fresh e-mail code to the signed-in user (only needed by passwordless users). One per minute. */
export async function sendReauthOtpAction(): Promise<ActionResult> {
  const { user, isDemo } = await requireSession();
  if (isDemo) return fail(DEMO_ACCOUNT_LOCKED);
  const now = Date.now();
  if (now - (lastOtpSentAt.get(user.id) ?? 0) < 60_000) return fail("שלחנו קוד לפני רגע. אפשר לבקש קוד חדש בעוד דקה.");
  lastOtpSentAt.set(user.id, now);
  await sendReauthOtp(user.email);
  return ok();
}

async function removeFiles(keys: string[]) {
  const storage = getStorage();
  for (const key of keys) {
    try {
      await storage.delete(key);
    } catch {
      // the rows are gone already; an orphaned encrypted blob is unreadable without its row
    }
  }
}

/**
 * Owner only. Permanently deletes the household (for every member) with all of its data and files, and then the owner's
 * own account too (the app has one household per account, so an account without one would be a dead end).
 * Requires typing "מחיקה".
 */
export async function deleteHouseholdAction(input: z.input<typeof confirmSchema>): Promise<ActionResult> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success || parsed.data.confirm.trim() !== DELETE_CONFIRM_WORD) return fail(`כדי למחוק צריך להקליד בדיוק: ${DELETE_CONFIRM_WORD}`);
  const { tenant, user, isDevAdmin, isDemo, sessionCreatedAt } = await requireSession();
  if (isDemo) return fail(DEMO_ACCOUNT_LOCKED);
  if (!isDevAdmin) {
    // the dev admin (non-production only) has no real credentials; every other user must re-authenticate
    const bad = await reauthFailure(user, parsed.data, sessionCreatedAt);
    if (bad) return fail(bad);
  }
  return runAction(async () => {
    const { storageKeys } = await deleteHousehold(tenant);
    await removeFiles(storageKeys);
    try {
      await removeFiles((await deleteAccount(tenant)).storageKeys);
    } catch {
      // e.g. the user is the only owner of another shared household: keep the account
    }
    return ok();
  });
}

/** Permanently deletes the user account (and every household where the user is the only member). Requires typing "מחיקה". */
export async function deleteAccountAction(input: z.input<typeof confirmSchema>): Promise<ActionResult> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success || parsed.data.confirm.trim() !== DELETE_CONFIRM_WORD) return fail(`כדי למחוק צריך להקליד בדיוק: ${DELETE_CONFIRM_WORD}`);
  const { tenant, user, isDevAdmin, isDemo, sessionCreatedAt } = await requireSession();
  if (isDemo) return fail(DEMO_ACCOUNT_LOCKED);
  if (isDevAdmin) return fail("אי אפשר למחוק את חשבון המנהל הזמני של סביבת הפיתוח.");
  const blocked = await accountDeletionBlocker(tenant);
  if (blocked) return fail(blocked);
  const bad = await reauthFailure(user, parsed.data, sessionCreatedAt);
  if (bad) return fail(bad);
  return runAction(async () => {
    const { storageKeys } = await deleteAccount(tenant);
    await removeFiles(storageKeys);
    return ok();
  });
}
