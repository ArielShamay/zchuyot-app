/** Shared facts for the public legal pages (/privacy, /terms). Update LEGAL_UPDATED whenever their text changes. */
export const LEGAL_UPDATED = "24.11.2026";

/** Contact address shown on the legal pages (CONTACT_EMAIL). Null when not configured. */
export function legalContactEmail(): string | null {
  const v = process.env.CONTACT_EMAIL?.trim();
  return v ? v : null;
}
