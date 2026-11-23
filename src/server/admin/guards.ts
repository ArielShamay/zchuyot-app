import { forbidden } from "@/server/dal/errors";
import type { PlatformActor } from "@/server/dal/catalog";
import { DEMO_ADMIN_READ_ONLY, isDemoUser } from "@/server/demo";

export type { PlatformActor };

/** The shared demo account (or any actor flagged read-only) may look at the admin screens but never change anything. */
export function isReadOnlyActor(a: PlatformActor): boolean {
  return a.readOnly === true || isDemoUser({ id: a.userId });
}

/** Every admin mutation (catalog, rates, verification, import, source check, review queue, roles, bans...). */
export function assertAdminWritable(a: PlatformActor): void {
  if (isReadOnlyActor(a)) throw forbidden(DEMO_ADMIN_READ_ONLY);
}

/** admin or content_editor. */
export function assertEditor(a: PlatformActor): void {
  if (a.platformRole !== "admin" && a.platformRole !== "content_editor") throw forbidden("הפעולה זמינה למנהלי תוכן בלבד.");
}

/** admin or content_editor, for a change (read-only actors rejected). */
export function assertEditorWrite(a: PlatformActor): void {
  assertEditor(a);
  assertAdminWritable(a);
}

/** admin only (users management). */
export function assertAdminOnly(a: PlatformActor): void {
  if (a.platformRole !== "admin") throw forbidden("הפעולה זמינה למנהלי מערכת בלבד.");
}

/** admin only, for a change (read-only actors rejected). */
export function assertAdminOnlyWrite(a: PlatformActor): void {
  assertAdminOnly(a);
  assertAdminWritable(a);
}
