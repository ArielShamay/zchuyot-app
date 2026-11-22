/** Hebrew labels for the admin console (self-contained on purpose: no dependency on other feature folders). */
export const AREA_HE: Record<string, string> = {
  mental: "בריאות הנפש",
  medical: "רפואה ושיקום",
  children: "ילדים",
  family_events: "אירועים משפחתיים",
  vehicle: "רכב וניידות",
  housing: "דיור",
  household: "משק בית",
  grants_payments: "מענקים ותגמולים",
  rehab_studies: "לימודים ושיקום תעסוקתי",
  process: "תהליכים והנחיות",
};
export const PAYMENT_MODEL_HE: Record<string, string> = {
  claim_refund: "החזר על בקשה",
  direct_provider: "תשלום ישיר לספק",
  annual_wallet: "יתרה שנתית",
  automatic_grant: "מענק אוטומטי",
  passive_discount: "הנחה או פטור",
  loan_or_large_grant: "מענק או הלוואה גדולים",
  event_grant: "מענק לאירוע",
};
export const STATUS_HE: Record<string, string> = { draft: "טיוטה", published: "פורסם", archived: "בארכיון" };
export const CHANNEL_HE: Record<string, string> = {
  personal_area: "האזור האישי באתר האגף",
  email: "מייל",
  mail: "דואר",
  district_clinic: "מרפאת המחוז",
  app: "אפליקציה",
  automatic: "אוטומטי, בלי הגשה",
  provider: "דרך הספק",
  other: "אחר",
};
export const UNIT_HE: Record<string, string> = {
  per_session: "למפגש",
  per_hour: "לשעה",
  per_month: "לחודש",
  per_year: "לשנה",
  one_time: "חד פעמי",
  percent: "אחוז",
  per_day: "ליום",
  per_night: "ללילה",
};
export const VAT_HE: Record<string, string> = { included: 'כולל מע"מ', excluded: 'לא כולל מע"מ', unknown: 'לא צוין אם כולל מע"מ' };
export const ROLE_HE: Record<string, string> = { user: "משתמש", content_editor: "עורך תוכן", admin: "מנהל" };
export const REVIEW_KIND_HE: Record<string, string> = { changed: "השתנה", new: "חדש", missing: "חסר בקבצים" };
export const INJURY_HE: Record<string, string> = { mental: "נפשי", ptsd: "פוסט טראומה", head: "ראש", limbs: "גפיים", back: "גב", vision: "ראייה", hearing: "שמיעה", other: "אחר" };
export const BENEFIT_HE: Record<string, string> = { tagmul: "תגמול", nitzrach: "נצרכות", tagam: "תגמול מיוחד" };

export const he = (map: Record<string, string>, key: string | null | undefined) => (key ? (map[key] ?? key) : "");
