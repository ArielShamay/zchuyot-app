import type { ModelReceipt, ReceiptExtraction, ReceiptField } from "./receipt-schema";

export function clamp01(n: unknown): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function toAgorot(n: number | null | undefined): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

function validIso(y: number, m: number, d: number): string | null {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Accepts ISO (yyyy-mm-dd) and the Israeli day-first forms dd/mm/yyyy, dd.mm.yy, dd-mm-yyyy. Else null. */
export function normalizeDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return validIso(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(t);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    return validIso(y, +m[2]!, +m[1]!);
  }
  return null;
}

/** Digits only; Israeli business ids are 8-9 digits (7 tolerated for dropped leading zeros). */
export function normalizeBusinessNumber(s: string | null | undefined): string | null {
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 9 ? digits : null;
}

export function normalizeCurrency(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s.trim().toUpperCase().replace(/[.\s"״']/g, "");
  if (["₪", "ILS", "NIS", "שח", "שקל", "שקלים", "שקלחדש", "שקליםחדשים"].includes(t)) return "ILS";
  if (t === "$" || t === "USD") return "USD";
  if (t === "€" || t === "EUR") return "EUR";
  return /^[A-Z]{3}$/.test(t) ? t : null;
}

function clean(s: string | null | undefined): string | null {
  const t = s?.replace(/\s+/g, " ").trim();
  return t ? t : null;
}

/** Pure: raw model JSON -> normalized extraction (agorot, ISO dates, clamped confidences, sanity warnings). */
export function normalizeReceipt(raw: ModelReceipt): ReceiptExtraction {
  const confidence = {} as Record<ReceiptField, number>;
  for (const k of Object.keys(raw.confidence) as ReceiptField[]) confidence[k] = clamp01(raw.confidence[k]);
  const warnings: string[] = [];

  const total = toAgorot(raw.total);
  const vat = toAgorot(raw.vat);
  const before = toAgorot(raw.before_vat);

  const issue = normalizeDate(raw.issue_date);
  if (raw.issue_date && !issue) {
    confidence.issue_date = 0;
    warnings.push("לא הצלחנו לקרוא את תאריך הקבלה בבירור");
  }
  const bn = normalizeBusinessNumber(raw.provider_business_number);
  if (raw.provider_business_number && !bn) confidence.provider_business_number = 0;

  const serviceDates = [...new Set(raw.service_dates.map(normalizeDate).filter((d): d is string => d !== null))].sort();

  if (total !== null && vat !== null && before !== null && Math.abs(before + vat - total) > 2) {
    for (const k of ["total", "vat", "before_vat"] as const) confidence[k] = Math.min(confidence[k], 0.3);
    warnings.push("הסכומים בקבלה לא מסתכמים. כדאי לבדוק אותם");
  }

  const units =
    typeof raw.units_count === "number" && Number.isFinite(raw.units_count) && raw.units_count > 0
      ? Math.round(raw.units_count)
      : null;

  return {
    document_type: raw.document_type,
    provider_name: clean(raw.provider_name),
    provider_business_number: bn,
    receipt_number: clean(raw.receipt_number),
    issue_date: issue,
    amounts: { total_agorot: total, vat_agorot: vat, before_vat_agorot: before },
    currency: normalizeCurrency(raw.currency),
    service_dates: serviceDates,
    units_count: units,
    beneficiary_name: clean(raw.beneficiary_name),
    service_description: clean(raw.service_description),
    confidence,
    warnings,
    raw_text: raw.raw_text,
  };
}
