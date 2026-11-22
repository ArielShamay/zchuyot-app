/** Plain, serialisable option types passed from server pages to the receipt client components. */

export type ProviderOpt = {
  id: string;
  name: string;
  kind: string;
  subcategory: string | null;
  entitlementId: string | null;
  businessNumber: string | null;
  chargesVat: boolean;
  isActive?: boolean;
};

export type MemberOpt = { id: string; name: string; relation: string };

/** How the entitlement is counted: sessions, months (framework with a billing period), days, nights or a single unit. */
export type UnitMode = "session" | "month" | "day" | "night" | "single";

export type EntitlementOpt = {
  id: string;
  code: string;
  nameHe: string;
  area: string;
  unit: UnitMode;
  /** Official rate subcategories (e.g. therapist types), used as suggestions on the provider form. */
  subcategories: string[];
};

export type ApprovalOpt = {
  providerId: string | null;
  entitlementId: string;
  familyMemberId: string | null;
  issuedAt: string | null;
  validUntil: string | null;
};

export type ReceiptFormData = {
  providers: ProviderOpt[];
  members: MemberOpt[];
  entitlements: EntitlementOpt[];
  approvals: ApprovalOpt[];
  /** Most recently used provider (smart default). */
  recentProviderId: string | null;
  /** Per provider: who and what the last receipts were for. */
  history: Record<string, { memberId: string | null; entitlementId: string | null }>;
};

export type ReceiptDraft = {
  providerId: string | null;
  memberId: string | null;
  entitlementId: string | null;
  /** ISO date or "" */
  serviceDate: string;
  /** "YYYY-MM" or "" (monthly frameworks) */
  periodMonth: string;
  units: number;
  sessionDates: string[];
  amountAgorot: number | null;
  vatIncluded: boolean;
  receiptNumber: string;
  notes: string;
};

export const UNIT_LABELS: Record<UnitMode, { noun: string; question: string }> = {
  session: { noun: "מפגשים", question: "כמה מפגשים כוסו בקבלה?" },
  month: { noun: "חודשים", question: "על כמה חודשים הקבלה?" },
  day: { noun: "ימים", question: "על כמה ימים הקבלה?" },
  night: { noun: "לילות", question: "על כמה לילות הקבלה?" },
  single: { noun: "יחידות", question: "כמה יחידות?" },
};
