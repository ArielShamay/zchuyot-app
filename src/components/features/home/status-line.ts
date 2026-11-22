import { plural } from "@/lib/engines";

/** The home screen never shows more than this many cards; the rest live quietly under "לכל המשימות". */
export const HOME_MAX_CARDS = 3;

/**
 * Calm one-sentence summary under the greeting. Small numbers only: it talks about the cards actually shown
 * (at most 3), never about a big total, and never about "overdue" things.
 */
export function homeStatusLine(openCount: number): string {
  if (openCount <= 0) return "הכל בסדר. אין משהו דחוף עכשיו.";
  if (openCount === 1) return "הכל בסדר. יש דבר אחד שכדאי לעשות השבוע.";
  const n = Math.min(openCount, HOME_MAX_CARDS);
  return `יש ${n} ${plural(n, "דבר", "דברים")} שכדאי לעשות השבוע. אפשר אחד אחד, בלי לחץ.`;
}

/** Notification bell badge: never a big alarming number. */
export function badgeCount(n: number): string {
  return n > 9 ? "9+" : String(n);
}

export function greetingFor(hour: number, firstName: string): string {
  const base = hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 18 ? "צהריים טובים" : "ערב טוב";
  return firstName ? `${base}, ${firstName}` : base;
}
