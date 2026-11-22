/**
 * Citation verification for admin-entered rates. Mirrors catalog/verify.mjs EXACTLY:
 *  - the quote must be a verbatim substring of the saved snapshot text (NFC + bidi marks/nbsp -> space + whitespace collapsed);
 *  - a non-null amount must appear as a numeric token in the quote (thousands separators ignored: 1,707.18 == 1707.18).
 */
export const normWs = (s: string): string => s.normalize("NFC").replace(/[\u200e\u200f\u202a-\u202e\u00a0]/g, " ").replace(/\s+/g, " ").trim();

/** Numeric tokens in a string, thousands separators removed. */
export function numbersIn(s: string): number[] {
  return [...s.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter((n) => Number.isFinite(n));
}

export type CitationCheck = { ok: true; quote: string } | { ok: false; error: string };

export function verifyCitation(snapshotText: string, quote: string, amount: number | null): CitationCheck {
  const q = normWs(quote);
  if (q.length < 3) return { ok: false, error: "צריך להדביק ציטוט מהדף הרשמי." };
  if (!normWs(snapshotText).includes(q)) return { ok: false, error: "הציטוט לא נמצא כלשונו בעמוד השמור של המקור הרשמי. אפשר להעתיק אותו מחדש מתוך תצוגת המקור." };
  if (amount !== null && !numbersIn(q).some((n) => Math.abs(n - amount) < 1e-9)) {
    return { ok: false, error: "הסכום שהוזן לא מופיע בציטוט. הסכום חייב להופיע במקור הרשמי." };
  }
  return { ok: true, quote: q };
}
