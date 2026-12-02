import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { agorot, householdCol, idCol, timestamps } from "./columns";
import {
  approvalStatusEnum,
  claimChannelEnum,
  claimStatusEnum,
  documentKindEnum,
  expectedStatusEnum,
  expenseStatusEnum,
  gapReasonEnum,
  householdEntitlementStateEnum,
  inquiryChannelEnum,
  paymentSourceEnum,
  providerKindEnum,
  taskPriorityEnum,
  taskSourceEnum,
  taskStatusEnum,
} from "./domain-enums";
import { entitlements } from "./catalog";
import { familyMembers } from "./profile";

/** Household-scoped operational data. EVERY table here has household_id (tenant key). */

export const providers = pgTable(
  "providers",
  {
    id: idCol(),
    householdId: householdCol(),
    name: text("name").notNull(),
    kind: providerKindEnum("kind").notNull().default("other"),
    /** e.g. therapist type; matched against entitlement_rates.subcategory. */
    subcategory: text("subcategory"),
    entitlementId: uuid("entitlement_id").references(() => entitlements.id, { onDelete: "set null" }),
    businessNumber: text("business_number"),
    pricePerUnitAgorot: agorot("price_per_unit_agorot"),
    chargesVat: boolean("charges_vat").notNull().default(false),
    learnedRateAgorot: agorot("learned_rate_agorot"),
    learnedRateConfirmedAt: timestamp("learned_rate_confirmed_at"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [index("providers_household_idx").on(t.householdId, t.isActive)],
);

export const approvals = pgTable(
  "approvals",
  {
    id: idCol(),
    householdId: householdCol(),
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => entitlements.id),
    providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }),
    familyMemberId: uuid("family_member_id").references(() => familyMembers.id, { onDelete: "set null" }),
    approvalNumber: text("approval_number"),
    issuedAt: date("issued_at", { mode: "string" }),
    validUntil: date("valid_until", { mode: "string" }),
    quotaUnits: integer("quota_units"),
    quotaAmountAgorot: agorot("quota_amount_agorot"),
    status: approvalStatusEnum("status").notNull().default("active"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [index("approvals_household_idx").on(t.householdId, t.status, t.validUntil)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: idCol(),
    householdId: householdCol(),
    familyMemberId: uuid("family_member_id")
      .notNull()
      .references(() => familyMembers.id),
    providerId: uuid("provider_id")
      .notNull()
      .references(() => providers.id),
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => entitlements.id),
    serviceDate: date("service_date", { mode: "string" }).notNull(),
    periodFrom: date("period_from", { mode: "string" }),
    periodTo: date("period_to", { mode: "string" }),
    /** sessions or months, depending on the rate unit. */
    units: integer("units").notNull().default(1),
    sessionDates: date("session_dates", { mode: "string" }).array().notNull().default([]),
    amountPaidAgorot: agorot("amount_paid_agorot").notNull(),
    vatIncluded: boolean("vat_included").notNull().default(true),
    receiptNumber: text("receipt_number"),
    expectedRefundAgorot: agorot("expected_refund_agorot"),
    expectedStatus: expectedStatusEnum("expected_status").notNull().default("unknown"),
    expectedExplanationHe: text("expected_explanation_he"),
    expectedBreakdown: jsonb("expected_breakdown").$type<Record<string, unknown> | null>(),
    status: expenseStatusEnum("status").notNull().default("pending_submission"),
    notes: text("notes"),
    ocrRaw: jsonb("ocr_raw").$type<Record<string, unknown> | null>(),
    dedupeHash: text("dedupe_hash"),
    /** Running number per household (#1, #2, ...). Assigned by a BEFORE INSERT trigger (migration 0004). */
    serial: integer("serial").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("expenses_household_serial_uq").on(t.householdId, t.serial),
    index("expenses_household_status_idx").on(t.householdId, t.status),
    index("expenses_household_service_date_idx").on(t.householdId, t.serviceDate),
    index("expenses_provider_idx").on(t.providerId),
    index("expenses_member_idx").on(t.familyMemberId),
    uniqueIndex("expenses_household_dedupe_uq").on(t.householdId, t.dedupeHash),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: idCol(),
    householdId: householdCol(),
    kind: documentKindEnum("kind").notNull().default("other"),
    storageKey: text("storage_key").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull().default(0),
    sha256: text("sha256").notNull(),
    originalName: text("original_name"),
    encrypted: boolean("encrypted").notNull().default(true),
    /** Polymorphic link: expense | claim | approval | payslip | provider | inquiry | ... */
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    uploadedBy: text("uploaded_by").references(() => user.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    index("documents_household_idx").on(t.householdId, t.kind),
    index("documents_entity_idx").on(t.householdId, t.entityType, t.entityId),
    index("documents_household_storage_key_idx").on(t.householdId, t.storageKey),
  ],
);

export const claims = pgTable(
  "claims",
  {
    id: idCol(),
    householdId: householdCol(),
    providerId: uuid("provider_id").references(() => providers.id, { onDelete: "set null" }),
    entitlementId: uuid("entitlement_id").references(() => entitlements.id),
    /** e.g. "2026-10" */
    periodLabel: text("period_label"),
    channel: claimChannelEnum("channel"),
    modReferenceNumber: text("mod_reference_number"),
    submittedAt: timestamp("submitted_at"),
    status: claimStatusEnum("status").notNull().default("draft"),
    statusChangedAt: timestamp("status_changed_at").notNull().defaultNow(),
    requestedAgorot: agorot("requested_agorot").notNull().default(0),
    /** null = unknown (some expense has no official rate). */
    expectedAgorot: agorot("expected_agorot"),
    gapReason: gapReasonEnum("gap_reason"),
    gapNote: text("gap_note"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("claims_household_status_idx").on(t.householdId, t.status),
    index("claims_provider_idx").on(t.providerId),
  ],
);

export const claimExpenses = pgTable(
  "claim_expenses",
  {
    id: idCol(),
    householdId: householdCol(),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("claim_expenses_expense_uq").on(t.expenseId),
    index("claim_expenses_claim_idx").on(t.claimId),
  ],
);

export const claimStatusEvents = pgTable(
  "claim_status_events",
  {
    id: idCol(),
    householdId: householdCol(),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => claims.id, { onDelete: "cascade" }),
    fromStatus: claimStatusEnum("from_status"),
    toStatus: claimStatusEnum("to_status").notNull(),
    at: timestamp("at").notNull().defaultNow(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    note: text("note"),
  },
  (t) => [index("claim_status_events_claim_idx").on(t.claimId, t.at)],
);

export const payslips = pgTable(
  "payslips",
  {
    id: idCol(),
    householdId: householdCol(),
    /** first day of the payslip month */
    month: date("month", { mode: "string" }).notNull(),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    parsed: boolean("parsed").notNull().default(false),
    totalAgorot: agorot("total_agorot"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("payslips_household_month_uq").on(t.householdId, t.month)],
);

export const payslipLines = pgTable(
  "payslip_lines",
  {
    id: idCol(),
    householdId: householdCol(),
    payslipId: uuid("payslip_id")
      .notNull()
      .references(() => payslips.id, { onDelete: "cascade" }),
    code: text("code"),
    label: text("label").notNull(),
    currentAgorot: agorot("current_agorot").notNull().default(0),
    diffAgorot: agorot("diff_agorot").notNull().default(0),
    matched: boolean("matched").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("payslip_lines_payslip_idx").on(t.payslipId)],
);

export const payments = pgTable(
  "payments",
  {
    id: idCol(),
    householdId: householdCol(),
    receivedOn: date("received_on", { mode: "string" }).notNull(),
    /** first day of the payslip month the money appeared in */
    payslipMonth: date("payslip_month", { mode: "string" }),
    amountAgorot: agorot("amount_agorot").notNull(),
    source: paymentSourceEnum("source").notNull().default("payslip"),
    payslipLineId: uuid("payslip_line_id").references(() => payslipLines.id, { onDelete: "set null" }),
    description: text("description"),
    /** Created automatically when the user marked a claim "paid" by hand; removed again if the status is changed back. */
    fromStatusChange: boolean("from_status_change").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index("payments_household_received_idx").on(t.householdId, t.receivedOn),
    /** a payslip line can become at most one payment (idempotency backstop for retries / double clicks) */
    uniqueIndex("payments_household_payslip_line_uq").on(t.householdId, t.payslipLineId).where(sql`${t.payslipLineId} is not null`),
    check("payments_amount_positive", sql`${t.amountAgorot} > 0`),
  ],
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: idCol(),
    householdId: householdCol(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    claimId: uuid("claim_id").references(() => claims.id, { onDelete: "cascade" }),
    /** for automatic grants that have no claim */
    entitlementId: uuid("entitlement_id").references(() => entitlements.id),
    amountAgorot: agorot("amount_agorot").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("payment_allocations_payment_idx").on(t.paymentId),
    index("payment_allocations_claim_idx").on(t.claimId),
    check("payment_allocations_target", sql`${t.claimId} is not null or ${t.entitlementId} is not null`),
    check("payment_allocations_amount_positive", sql`${t.amountAgorot} > 0`),
  ],
);

export const inquiries = pgTable(
  "inquiries",
  {
    id: idCol(),
    householdId: householdCol(),
    claimId: uuid("claim_id").references(() => claims.id, { onDelete: "set null" }),
    topic: text("topic").notNull(),
    channel: inquiryChannelEnum("channel").notNull().default("phone"),
    occurredAt: timestamp("occurred_at").notNull().defaultNow(),
    contactName: text("contact_name"),
    summary: text("summary"),
    followUpOn: date("follow_up_on", { mode: "string" }),
    ...timestamps(),
  },
  (t) => [index("inquiries_household_idx").on(t.householdId, t.occurredAt)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: idCol(),
    householdId: householdCol(),
    title: text("title").notNull(),
    description: text("description"),
    dueOn: date("due_on", { mode: "string" }),
    /** "How long will it take", in minutes (optional). */
    estimatedMinutes: integer("estimated_minutes"),
    status: taskStatusEnum("status").notNull().default("open"),
    priority: taskPriorityEnum("priority").notNull().default("normal"),
    relatedType: text("related_type"),
    relatedId: uuid("related_id"),
    source: taskSourceEnum("source").notNull().default("manual"),
    /** Idempotency key for system-generated tasks; unique per household. */
    systemKey: text("system_key"),
    completedAt: timestamp("completed_at"),
    ...timestamps(),
  },
  (t) => [
    index("tasks_household_status_idx").on(t.householdId, t.status, t.dueOn),
    uniqueIndex("tasks_household_system_key_uq").on(t.householdId, t.systemKey),
  ],
);

/** History of a task ("updated on 1.2.3"): created, edited, status changes and free-text updates. */
export const taskEvents = pgTable(
  "task_events",
  {
    id: idCol(),
    householdId: householdCol(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    /** created | edited | status | note */
    kind: text("kind").notNull(),
    note: text("note"),
    /** edited / status: { field: [before, after] } */
    changes: jsonb("changes").$type<Record<string, [unknown, unknown]> | null>(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    at: timestamp("at").notNull().defaultNow(),
  },
  (t) => [index("task_events_task_idx").on(t.taskId, t.at)],
);

/** Per-household state of a catalog entitlement (passive discount active?, wallet balance, dismissed...). */
export const householdEntitlements = pgTable(
  "household_entitlements",
  {
    id: idCol(),
    householdId: householdCol(),
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => entitlements.id, { onDelete: "cascade" }),
    state: householdEntitlementStateEnum("state").notNull().default("to_check"),
    walletBalanceAgorot: agorot("wallet_balance_agorot"),
    walletYear: integer("wallet_year"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("household_entitlements_uq").on(t.householdId, t.entitlementId)],
);
