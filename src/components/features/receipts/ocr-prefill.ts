import type { MemberOpt, ProviderOpt, ReceiptDraft } from "./types";

/** The subset of the OCR extraction this screen uses (structurally compatible with ReceiptExtraction). */
export type ExtractionLike = {
  provider_name: string | null;
  provider_business_number: string | null;
  receipt_number: string | null;
  issue_date: string | null;
  amounts: { total_agorot: number | null };
  service_dates: string[];
  units_count: number | null;
  beneficiary_name: string | null;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s"'`׳״.,\-()]/g, "")
    .replace(/בעמ$/, "");

/** Two names match when one contains the other (at least 3 letters), ignoring spaces, quotes and "בע״מ". */
export function namesMatch(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x.length < 3 || y.length < 3) return false;
  return x === y || x.includes(y) || y.includes(x);
}

export function matchProvider(providers: ProviderOpt[], ex: Pick<ExtractionLike, "provider_name" | "provider_business_number">): ProviderOpt | null {
  const bn = ex.provider_business_number?.replace(/\D/g, "");
  if (bn) {
    const byNumber = providers.find((p) => p.businessNumber?.replace(/\D/g, "") === bn);
    if (byNumber) return byNumber;
  }
  if (ex.provider_name) return providers.find((p) => namesMatch(p.name, ex.provider_name as string)) ?? null;
  return null;
}

export function matchMember(members: MemberOpt[], name: string | null): MemberOpt | null {
  if (!name) return null;
  const n = norm(name);
  if (n.length < 2) return null;
  // The member's full name (or a first name of 2+ letters) appears in the printed name.
  return members.find((m) => {
    const mn = norm(m.name);
    return mn.length >= 2 && (mn === n || n.includes(mn));
  }) ?? null;
}

export type Prefill = {
  patch: Partial<ReceiptDraft>;
  /** Provider printed on the receipt that is not in the household yet (offer to add it). */
  newProviderName: string | null;
  /** Human labels of the fields that were filled in, for the status line. */
  filled: string[];
};

/**
 * Turns an OCR extraction into draft values. Only fields in `untouched` are filled, so the person's own edits always win.
 * Money is already agorot, dates ISO.
 */
export function prefillFromExtraction(ex: ExtractionLike, opts: { providers: ProviderOpt[]; members: MemberOpt[]; untouched: (key: keyof ReceiptDraft) => boolean }): Prefill {
  const patch: Partial<ReceiptDraft> = {};
  const filled: string[] = [];
  const put = <K extends keyof ReceiptDraft>(key: K, value: ReceiptDraft[K], label: string) => {
    if (!opts.untouched(key)) return;
    patch[key] = value;
    filled.push(label);
  };

  const provider = matchProvider(opts.providers, ex);
  if (provider) put("providerId", provider.id, "ספק");
  const newProviderName = !provider && ex.provider_name?.trim() ? ex.provider_name.trim() : null;

  const member = matchMember(opts.members, ex.beneficiary_name);
  if (member) put("memberId", member.id, "מוטב");

  if (ex.amounts.total_agorot && ex.amounts.total_agorot > 0) put("amountAgorot", ex.amounts.total_agorot, "סכום");
  const date = ex.service_dates[0] ?? ex.issue_date;
  if (date) put("serviceDate", date, "תאריך");
  if (ex.receipt_number) put("receiptNumber", ex.receipt_number, "מספר קבלה");
  const dates = [...new Set(ex.service_dates)].sort();
  if (dates.length > 1) put("sessionDates", dates, "תאריכי מפגשים");
  const units = ex.units_count && Number.isInteger(ex.units_count) && ex.units_count > 0 ? ex.units_count : dates.length > 1 ? dates.length : null;
  if (units) put("units", units, "כמות");

  return { patch, newProviderName, filled };
}
