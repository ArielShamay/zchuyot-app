import { forbidden } from "@/server/dal/errors";
import type { PlatformActor } from "@/server/dal/catalog";

export type { PlatformActor };

/** admin or content_editor. */
export function assertEditor(a: PlatformActor): void {
  if (a.platformRole !== "admin" && a.platformRole !== "content_editor") throw forbidden("הפעולה זמינה למנהלי תוכן בלבד.");
}

/** admin only (users management). */
export function assertAdminOnly(a: PlatformActor): void {
  if (a.platformRole !== "admin") throw forbidden("הפעולה זמינה למנהלי מערכת בלבד.");
}
