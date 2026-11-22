/**
 * Engine-level types. Engines are pure: they never import src/db or src/server.
 * String unions mirror src/db/schema/domain-enums.ts (kept structurally compatible).
 */
import type { IsoDate } from "./dates";

export type RateUnit = "per_session" | "per_hour" | "per_month" | "per_year" | "one_time" | "percent" | "per_day" | "per_night";
export type VatMode = "included" | "excluded" | "unknown";
export type PaymentModel =
  | "claim_refund"
  | "direct_provider"
  | "annual_wallet"
  | "automatic_grant"
  | "passive_discount"
  | "loan_or_large_grant"
  | "event_grant";
export type ExpectedStatus = "known" | "unknown" | "over_quota" | "over_cap";
export type ClaimStatus =
  | "draft"
  | "ready"
  | "submitted"
  | "in_review"
  | "needs_completion"
  | "approved"
  | "partially_paid"
  | "paid"
  | "closed"
  | "rejected"
  | "appealed";
export type GapReason =
  | "rate_cap"
  | "annual_cap"
  | "over_quota"
  | "in_transit"
  | "missing_document"
  | "wrong_classification"
  | "unknown";

/** One version of an official rate. amountAgorot null = not published (never treated as 0). percent unit: basis points. */
export type RateInput = {
  id?: string;
  labelHe: string;
  amountAgorot: number | null;
  unit: RateUnit;
  vat: VatMode;
  subcategory?: string | null;
  validFrom?: IsoDate | null;
  validTo?: IsoDate | null;
};

export type DeadlineRule = { type: string; value: unknown } | null | undefined;

export type EligibilityRules = {
  min_disability_percent?: number | null;
  min_disability_percent_pre1996?: number | null;
  injury_types?: string[];
  requires_special_rating_100plus?: boolean;
  requires_benefit_types?: string[];
  child_age_min?: number | null;
  child_age_max?: number | null;
  notes?: string;
};

/** Catalog entitlement as seen by the engines. */
export type CatalogEntitlement = {
  id?: string;
  code: string;
  nameHe: string;
  area?: string;
  paymentModel: PaymentModel;
  eligibilityRules: EligibilityRules;
  deadlineRule?: DeadlineRule;
  paysInMonth?: number | null;
  payslipCode?: string | null;
  rates?: RateInput[];
};

export type ProfileInput = {
  disabilityPercent: number | null;
  special100plus?: boolean;
  injuryTypes: string[];
  recognizedAt?: IsoDate | null;
  recognizedBefore1996?: boolean;
  benefitTypes: string[];
};

export type FamilyMemberInput = {
  id: string;
  name: string;
  relation: "self" | "spouse" | "child" | "parent" | "sibling" | "other";
  birthDate?: IsoDate | null;
  schoolGradeOverride?: number | null;
  isActive?: boolean;
};
