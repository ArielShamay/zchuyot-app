import type { PaymentModel, RateInput, RateUnit } from "@/lib/engines";
import { selectRates } from "@/lib/engines";

/** Hebrew labels for catalog areas (entitlements.area). Unknown areas fall back to the raw key. */
export const AREA_LABELS: Record<string, string> = {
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
export const areaLabel = (area: string | undefined | null) => (area ? (AREA_LABELS[area] ?? area) : "אחר");

/** The seven payment models (spec 3.1) in plain words. */
export const PAYMENT_MODEL_PLAIN: Record<PaymentModel, { label: string; plain: string }> = {
  claim_refund: { label: "החזר על בקשה", plain: "משלמים לספק ואחר כך מגישים בקשה לקבל החזר." },
  direct_provider: { label: "תשלום ישיר לספק", plain: "האגף משלם ישירות לספק, ואתם משלמים רק את ההשתתפות העצמית אם יש." },
  annual_wallet: { label: "יתרה שנתית", plain: "יש יתרה לשנה שאפשר לנצל, והיא מתעדכנת עם כל שימוש." },
  automatic_grant: { label: "מענק אוטומטי", plain: "מגיע לבד בתלוש, בלי להגיש בקשה." },
  passive_discount: { label: "הנחה או פטור", plain: "הנחה או פטור שחלים מול גוף אחר, בלי בקשת החזר." },
  loan_or_large_grant: { label: "מענק או הלוואה גדולים", plain: "מגישים בקשה מראש, ויש תהליך אישור." },
  event_grant: { label: "מענק לאירוע", plain: "מגישים בקשה סביב האירוע, בתוך מועד קבוע." },
};
export const paymentModelLabel = (m: PaymentModel) => PAYMENT_MODEL_PLAIN[m]?.label ?? m;
export const paymentModelPlain = (m: PaymentModel) => PAYMENT_MODEL_PLAIN[m]?.plain ?? "";

export const CHANNEL_LABELS: Record<string, string> = {
  personal_area: "האזור האישי באתר האגף",
  email: "מייל",
  mail: "דואר",
  district_clinic: "מרפאת המחוז",
  app: "אפליקציה",
  automatic: "אוטומטי, בלי הגשה",
  provider: "דרך הספק",
  other: "אחר",
};
export const channelLabel = (c: string | null | undefined) => (c ? (CHANNEL_LABELS[c] ?? c) : null);

export const UNIT_LABELS: Record<RateUnit, string> = {
  per_session: "למפגש",
  per_hour: "לשעה",
  per_month: "לחודש",
  per_year: "לשנה",
  one_time: "חד פעמי",
  percent: "אחוז",
  per_day: "ליום",
  per_night: "ללילה",
};

export const VAT_LABELS = { included: "כולל מע\"מ", excluded: "לא כולל מע\"מ", unknown: "לא צוין אם כולל מע\"מ" } as const;

/** Formats basis points as a percent text (7500 -> "75%"). */
export function percentText(basisPoints: number): string {
  const p = basisPoints / 100;
  return `${Number.isInteger(p) ? p : p.toFixed(1)}%`;
}

export type AmountSummary =
  | { kind: "unknown" }
  | { kind: "single"; agorot: number; unit: RateUnit }
  | { kind: "percent"; basisPoints: number }
  | { kind: "range"; min: number; max: number; count: number };

/** One-line amount for a card: derived only from rates in force today; never invented. */
export function summarizeAmount(rates: readonly RateInput[] | undefined, today: string): AmountSummary {
  const valid = selectRates(rates ?? [], today, null).filter((r) => r.amountAgorot !== null);
  if (valid.length === 0) return { kind: "unknown" };
  const money = valid.filter((r) => r.unit !== "percent");
  if (money.length === 0) return { kind: "percent", basisPoints: valid[0].amountAgorot as number };
  const amounts = money.map((r) => r.amountAgorot as number);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  if (min === max || money.length === 1) return { kind: "single", agorot: min, unit: money[0].unit };
  return { kind: "range", min, max, count: money.length };
}

export const MONTH_NAMES_HE = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
