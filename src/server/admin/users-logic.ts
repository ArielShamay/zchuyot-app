/** Pure guard rules for user management (unit tested). */
export const PLATFORM_ROLES = ["user", "content_editor", "admin"] as const;
export type PlatformRoleValue = (typeof PLATFORM_ROLES)[number];

type Verdict = { ok: true } | { ok: false; error: string };

type Base = { actorId: string; targetId: string; targetRole: string; targetBanned: boolean; activeAdmins: number };

/** Number of active (not banned) admins that would remain after the change. */
const remainingAdmins = (b: Base, stillActiveAdmin: boolean) => b.activeAdmins - (b.targetRole === "admin" && !b.targetBanned ? 1 : 0) + (stillActiveAdmin ? 1 : 0);

export function checkRoleChange(i: Base & { newRole: PlatformRoleValue }): Verdict {
  if (i.newRole === i.targetRole) return { ok: false, error: "זה כבר התפקיד של המשתמש." };
  if (i.targetRole === "admin" && i.newRole !== "admin" && remainingAdmins(i, false) < 1) {
    return { ok: false, error: i.actorId === i.targetId ? "אי אפשר להוריד את עצמך מתפקיד מנהל כשאת/ה המנהל/ת האחרון/ה." : "אי אפשר להוריד את המנהל האחרון. צריך לפחות מנהל אחד פעיל." };
  }
  return { ok: true };
}

export function checkBanChange(i: Base & { ban: boolean }): Verdict {
  if (i.ban === i.targetBanned) return { ok: false, error: i.ban ? "המשתמש כבר חסום." : "המשתמש לא חסום." };
  if (i.ban && i.actorId === i.targetId) return { ok: false, error: "אי אפשר לחסום את החשבון שלך." };
  if (i.ban && i.targetRole === "admin" && remainingAdmins(i, false) < 1) return { ok: false, error: "אי אפשר לחסום את המנהל האחרון." };
  return { ok: true };
}
