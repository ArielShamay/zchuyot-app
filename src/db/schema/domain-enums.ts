import { pgEnum } from "drizzle-orm/pg-core";

/**
 * Domain enums. Each is declared once as a const tuple (usable in zod / UI) and once as a pgEnum.
 * MONEY: every amount in the database is an integer number of agorot (1 NIS = 100 agorot), stored as
 * bigint (JS number, safe up to 9e15). Never floats. See `agorot()` in ./columns.ts.
 */
function enumOf<const T extends readonly [string, ...string[]]>(name: string, values: T) {
  return pgEnum(name, values as unknown as [T[number], ...T[number][]]);
}

export const PAYMENT_MODELS = [
  "claim_refund",
  "direct_provider",
  "annual_wallet",
  "automatic_grant",
  "passive_discount",
  "loan_or_large_grant",
  "event_grant",
] as const;
export type PaymentModel = (typeof PAYMENT_MODELS)[number];
export const paymentModelEnum = enumOf("payment_model", PAYMENT_MODELS);

export const ENTITLEMENT_AREAS = [
  "mental",
  "medical",
  "children",
  "family_events",
  "vehicle",
  "housing",
  "household",
  "grants_payments",
  "rehab_studies",
  "process",
] as const;
export type EntitlementArea = (typeof ENTITLEMENT_AREAS)[number];

export const SUBMISSION_CHANNELS = [
  "personal_area",
  "email",
  "mail",
  "district_clinic",
  "app",
  "automatic",
  "provider",
  "other",
] as const;
export type SubmissionChannel = (typeof SUBMISSION_CHANNELS)[number];

export const CATALOG_STATUSES = ["draft", "published", "archived"] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];
export const catalogStatusEnum = enumOf("catalog_status", CATALOG_STATUSES);

export const RATE_UNITS = [
  "per_session",
  "per_hour",
  "per_month",
  "per_year",
  "one_time",
  "percent",
  "per_day",
  "per_night",
] as const;
export type RateUnit = (typeof RATE_UNITS)[number];
export const rateUnitEnum = enumOf("rate_unit", RATE_UNITS);

export const VAT_MODES = ["included", "excluded", "unknown"] as const;
export type VatMode = (typeof VAT_MODES)[number];
export const vatModeEnum = enumOf("vat_mode", VAT_MODES);

export const REVIEW_KINDS = ["changed", "new", "missing"] as const;
export const reviewKindEnum = enumOf("review_kind", REVIEW_KINDS);
export const REVIEW_STATUSES = ["open", "resolved"] as const;
export const reviewStatusEnum = enumOf("review_status", REVIEW_STATUSES);

export const CONTACT_KINDS = ["phone", "fax", "email", "url", "address"] as const;
export const contactKindEnum = enumOf("contact_kind", CONTACT_KINDS);

export const INJURY_TYPES = ["mental", "ptsd", "head", "limbs", "back", "vision", "hearing", "other"] as const;
export type InjuryType = (typeof INJURY_TYPES)[number];
export const BENEFIT_TYPES = ["tagmul", "nitzrach", "tagam"] as const;
export type BenefitType = (typeof BENEFIT_TYPES)[number];

export const FAMILY_RELATIONS = ["self", "spouse", "child", "parent", "sibling", "other"] as const;
export type FamilyRelation = (typeof FAMILY_RELATIONS)[number];
export const familyRelationEnum = enumOf("family_relation", FAMILY_RELATIONS);

export const PROVIDER_KINDS = [
  "therapist",
  "daycare",
  "afterschool",
  "camp",
  "clinic",
  "pharmacy",
  "supplier",
  "other",
] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];
export const providerKindEnum = enumOf("provider_kind", PROVIDER_KINDS);

export const APPROVAL_STATUSES = ["active", "expired", "renewed", "cancelled"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export const approvalStatusEnum = enumOf("approval_status", APPROVAL_STATUSES);

export const EXPECTED_STATUSES = ["known", "unknown", "over_quota", "over_cap"] as const;
export type ExpectedStatus = (typeof EXPECTED_STATUSES)[number];
export const expectedStatusEnum = enumOf("expected_status", EXPECTED_STATUSES);

export const EXPENSE_STATUSES = ["pending_submission", "in_claim", "not_for_submission", "rejected"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];
export const expenseStatusEnum = enumOf("expense_status", EXPENSE_STATUSES);

export const DOCUMENT_KINDS = ["receipt", "approval", "payslip", "letter", "form", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const documentKindEnum = enumOf("document_kind", DOCUMENT_KINDS);

export const CLAIM_STATUSES = [
  "draft",
  "ready",
  "submitted",
  "in_review",
  "needs_completion",
  "approved",
  "partially_paid",
  "paid",
  "closed",
  "rejected",
  "appealed",
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export const claimStatusEnum = enumOf("claim_status", CLAIM_STATUSES);

export const CLAIM_CHANNELS = ["personal_area", "email", "mail", "district_clinic", "shikum_me", "other"] as const;
export type ClaimChannel = (typeof CLAIM_CHANNELS)[number];
export const claimChannelEnum = enumOf("claim_channel", CLAIM_CHANNELS);

export const GAP_REASONS = [
  "rate_cap",
  "annual_cap",
  "over_quota",
  "in_transit",
  "missing_document",
  "wrong_classification",
  "unknown",
] as const;
export type GapReason = (typeof GAP_REASONS)[number];
export const gapReasonEnum = enumOf("gap_reason", GAP_REASONS);

export const PAYMENT_SOURCES = ["payslip", "bank_transfer", "direct_provider", "wallet"] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export const paymentSourceEnum = enumOf("payment_source", PAYMENT_SOURCES);

export const INQUIRY_CHANNELS = ["phone", "email", "visit", "personal_area"] as const;
export type InquiryChannel = (typeof INQUIRY_CHANNELS)[number];
export const inquiryChannelEnum = enumOf("inquiry_channel", INQUIRY_CHANNELS);

export const TASK_STATUSES = ["open", "done", "snoozed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const taskStatusEnum = enumOf("task_status", TASK_STATUSES);
export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const taskPriorityEnum = enumOf("task_priority", TASK_PRIORITIES);
export const TASK_SOURCES = ["manual", "system"] as const;
export const taskSourceEnum = enumOf("task_source", TASK_SOURCES);

export const HOUSEHOLD_ENTITLEMENT_STATES = ["active", "inactive", "to_check", "dismissed"] as const;
export type HouseholdEntitlementState = (typeof HOUSEHOLD_ENTITLEMENT_STATES)[number];
export const householdEntitlementStateEnum = enumOf("household_entitlement_state", HOUSEHOLD_ENTITLEMENT_STATES);

export const NOTIFICATION_KINDS = [
  "monthly_submission",
  "missing_recurring_receipt",
  "claim_unpaid_45d",
  "claim_balance_30d",
  "completion_untouched",
  "approval_expiring",
  "quota_low",
  "cap_80",
  "wallet_unused",
  "grant_missing",
  "event_deadline",
  "entitlement_deadline",
  "rate_update",
  "task_due",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
