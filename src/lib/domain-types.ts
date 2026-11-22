/**
 * Domain types for UI / server code. Re-exported from the pure engines so the UI can import them without touching src/db.
 * ClaimStatus matches the DB enum `claim_status` exactly (draft, ready, submitted, in_review, needs_completion,
 * approved, partially_paid, paid, closed, rejected, appealed).
 */
export type { ClaimStatus, GapReason, ExpectedStatus, PaymentModel, RateUnit, VatMode } from "@/lib/engines/types";
export { CLAIM_STATUS_LABEL_HE, NEXT_STEP_HE } from "@/lib/engines/claim-state-machine";
export { CLAIM_STATUSES, GAP_REASONS, EXPENSE_STATUSES, PROVIDER_KINDS, FAMILY_RELATIONS, PAYMENT_MODELS } from "@/db/schema/domain-enums";
