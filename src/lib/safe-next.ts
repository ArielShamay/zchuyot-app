/**
 * Sanitises a post-auth `next` redirect target: only same-origin relative paths are allowed
 * (no `//host`, no backslashes - browsers treat a backslash as a slash -, no scheme, no control characters).
 * Anything else -> `fallback`. Used by login, register, verify, /invite and notification links.
 */
const BACKSLASH = String.fromCharCode(92);
const SAFE_START = new RegExp("^/(?![/" + BACKSLASH + BACKSLASH + "])");
const CONTROL = /[\u0000-\u001f\u007f]/;

export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (next.includes(BACKSLASH) || !SAFE_START.test(next) || CONTROL.test(next)) return fallback;
  try {
    const origin = "http://safe-next.invalid";
    if (new URL(next, origin).origin !== origin) return fallback;
  } catch {
    return fallback;
  }
  return next;
}
