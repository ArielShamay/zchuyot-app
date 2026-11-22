/** Hebrew labels shared by the receipts / providers / family / documents screens. Pure data, safe in client and server code. */

export const AREA_LABELS: Record<string, string> = {
  mental: "בריאות הנפש",
  medical: "רפואה",
  children: "ילדים",
  family_events: "אירועי משפחה",
  vehicle: "רכב",
  housing: "דיור",
  household: "משק בית",
  grants_payments: "מענקים ותשלומים",
  rehab_studies: "שיקום ולימודים",
  process: "תהליכים כלליים",
};
export const areaLabel = (area: string | null | undefined) => (area ? (AREA_LABELS[area] ?? "אחר") : "אחר");

export const PROVIDER_KIND_OPTIONS = [
  { value: "therapist", label: "מטפל/ת" },
  { value: "daycare", label: "מעון / גן" },
  { value: "afterschool", label: "צהרון" },
  { value: "camp", label: "קייטנה" },
  { value: "clinic", label: "מרפאה / מכון" },
  { value: "pharmacy", label: "בית מרקחת" },
  { value: "supplier", label: "ספק ציוד / שירות" },
  { value: "other", label: "אחר" },
] as const;
export type ProviderKindValue = (typeof PROVIDER_KIND_OPTIONS)[number]["value"];
export const providerKindLabel = (k: string | null | undefined) => PROVIDER_KIND_OPTIONS.find((o) => o.value === k)?.label ?? "אחר";

export const RELATION_OPTIONS = [
  { value: "self", label: "אני" },
  { value: "spouse", label: "בן/בת זוג" },
  { value: "child", label: "ילד/ה" },
  { value: "parent", label: "הורה" },
  { value: "sibling", label: "אח/ות" },
  { value: "other", label: "אחר" },
] as const;
export type RelationValue = (typeof RELATION_OPTIONS)[number]["value"];
export const relationLabel = (r: string | null | undefined) => RELATION_OPTIONS.find((o) => o.value === r)?.label ?? "";

export const DOCUMENT_KIND_OPTIONS = [
  { value: "receipt", label: "קבלה" },
  { value: "approval", label: "אישור / התחייבות" },
  { value: "letter", label: "מכתב מהאגף" },
  { value: "form", label: "טופס" },
  { value: "payslip", label: "תלוש" },
  { value: "other", label: "אחר" },
] as const;
export type DocumentKindValue = (typeof DOCUMENT_KIND_OPTIONS)[number]["value"];
export const documentKindLabel = (k: string) => DOCUMENT_KIND_OPTIONS.find((o) => o.value === k)?.label ?? "מסמך";

export const EXPENSE_STATUS_LABELS = {
  pending_submission: "ממתינה להגשה",
  in_claim: "בבקשה",
  not_for_submission: "לא להגשה",
  rejected: "נדחתה",
} as const;
export type ExpenseStatusValue = keyof typeof EXPENSE_STATUS_LABELS;

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  expense: "קבלה",
  claim: "בקשה",
  approval: "התחייבות",
  payslip: "תלוש",
  provider: "ספק",
  inquiry: "בירור",
};

/** Where a document's entity lives in the app (null = no page). */
export function entityHref(entityType: string | null, entityId: string | null): string | null {
  if (!entityType || !entityId) return null;
  switch (entityType) {
    case "expense":
      return `/receipts/${entityId}`;
    case "claim":
      return `/claims/${entityId}`;
    case "provider":
      return `/providers/${entityId}`;
    case "payslip":
      return `/money/payslips/${entityId}`;
    default:
      return null;
  }
}

/** First day / last day of a "YYYY-MM" month, as ISO dates. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
