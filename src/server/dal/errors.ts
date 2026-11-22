import { fail, type ActionResult } from "@/lib/action-result";

export type DomainErrorCode = "forbidden" | "not_found" | "invalid" | "conflict";

/** Thrown by the DAL / services. `messageHe` is user-presentable. */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    public readonly messageHe: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(`${code}: ${messageHe}`);
    this.name = "DomainError";
  }
}

export const forbidden = (msg = "אין לך הרשאה לבצע את הפעולה הזו.") => new DomainError("forbidden", msg);
export const notFound = (what = "הפריט") => new DomainError("not_found", `${what} לא נמצא.`);
export const invalid = (msg: string, details?: Record<string, unknown>) => new DomainError("invalid", msg, details);
export const conflict = (msg: string, details?: Record<string, unknown>) => new DomainError("conflict", msg, details);

/**
 * Wraps a server-action body: DomainError -> { ok:false, error } (Hebrew), anything else is rethrown.
 * Usage: `return runAction(async () => ok(await createExpense(ctx, input)))`.
 */
export async function runAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DomainError) return fail(e.messageHe);
    throw e;
  }
}
