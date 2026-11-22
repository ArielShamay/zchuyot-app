import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { agorot, idCol, timestamps } from "./columns";
import {
  catalogStatusEnum,
  contactKindEnum,
  paymentModelEnum,
  rateUnitEnum,
  reviewKindEnum,
  reviewStatusEnum,
  vatModeEnum,
} from "./domain-enums";

/**
 * GLOBAL catalog (no householdId). Written only by the catalog importer / admin tools.
 * Amounts: integer agorot. For unit = 'percent' the amount holds percent x 100 (basis points, 75% = 7500).
 */
export const officialSources = pgTable(
  "official_sources",
  {
    id: idCol(),
    url: text("url").notNull(),
    title: text("title"),
    type: text("type"),
    fetchedAt: timestamp("fetched_at"),
    contentSha256: text("content_sha256"),
    textPath: text("text_path"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("official_sources_url_uq").on(t.url)],
);

export const sourceCitations = pgTable(
  "source_citations",
  {
    id: idCol(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => officialSources.id, { onDelete: "cascade" }),
    quoteHe: text("quote_he").notNull(),
    /** sha256 of the normalised quote (dedupe key within a source). */
    quoteKey: text("quote_key").notNull(),
    fetchedAt: timestamp("fetched_at"),
    contentSha256: text("content_sha256"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("source_citations_source_quote_uq").on(t.sourceId, t.quoteKey)],
);

export const entitlements = pgTable(
  "entitlements",
  {
    id: idCol(),
    code: text("code").notNull(),
    nameHe: text("name_he").notNull(),
    area: text("area").notNull(),
    paymentModel: paymentModelEnum("payment_model").notNull(),
    summaryHe: text("summary_he").notNull().default(""),
    eligibilityHe: text("eligibility_he").notNull().default(""),
    eligibilityRules: jsonb("eligibility_rules").$type<Record<string, unknown>>().notNull().default({}),
    requiredDocumentsHe: text("required_documents_he").array().notNull().default([]),
    howToApplyHe: text("how_to_apply_he").notNull().default(""),
    submissionChannel: text("submission_channel"),
    deadlineHe: text("deadline_he"),
    deadlineRule: jsonb("deadline_rule").$type<{ type: string; value: unknown } | null>(),
    paysInMonth: integer("pays_in_month"),
    payslipCode: text("payslip_code"),
    priorApprovalRequired: boolean("prior_approval_required"),
    status: catalogStatusEnum("status").notNull().default("draft"),
    verified: boolean("verified").notNull().default(false),
    /** Who marked the entitlement verified and when. Both null whenever `verified` is false. */
    verifiedBy: text("verified_by").references(() => user.id, { onDelete: "set null" }),
    verifiedAt: timestamp("verified_at"),
    notesHe: text("notes_he"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("entitlements_code_uq").on(t.code), index("entitlements_area_idx").on(t.area, t.status)],
);

export const entitlementRates = pgTable(
  "entitlement_rates",
  {
    id: idCol(),
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => entitlements.id, { onDelete: "cascade" }),
    labelHe: text("label_he").notNull(),
    /** null = "not published on the official site" (never 0). */
    amountAgorot: agorot("amount_agorot"),
    unit: rateUnitEnum("unit").notNull(),
    vat: vatModeEnum("vat").notNull().default("unknown"),
    subcategory: text("subcategory"),
    validFrom: date("valid_from", { mode: "string" }),
    validTo: date("valid_to", { mode: "string" }),
    citationId: uuid("citation_id").references(() => sourceCitations.id, { onDelete: "set null" }),
    createdBy: text("created_by").notNull().default("import"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("entitlement_rates_entitlement_idx").on(t.entitlementId, t.validFrom)],
);

export const entitlementCitations = pgTable(
  "entitlement_citations",
  {
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => entitlements.id, { onDelete: "cascade" }),
    citationId: uuid("citation_id")
      .notNull()
      .references(() => sourceCitations.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.entitlementId, t.citationId] })],
);

export const payslipCodes = pgTable(
  "payslip_codes",
  {
    id: idCol(),
    code: text("code").notNull(),
    labelHe: text("label_he").notNull(),
    descriptionHe: text("description_he"),
    citationId: uuid("citation_id").references(() => sourceCitations.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [uniqueIndex("payslip_codes_code_uq").on(t.code)],
);

export const officialContacts = pgTable(
  "official_contacts",
  {
    id: idCol(),
    labelHe: text("label_he").notNull(),
    kind: contactKindEnum("kind").notNull(),
    value: text("value").notNull(),
    hoursHe: text("hours_he"),
    district: text("district"),
    citationId: uuid("citation_id").references(() => sourceCitations.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [uniqueIndex("official_contacts_kind_value_uq").on(t.kind, t.value)],
);

export const catalogReviewQueue = pgTable(
  "catalog_review_queue",
  {
    id: idCol(),
    sourceId: uuid("source_id").references(() => officialSources.id, { onDelete: "cascade" }),
    kind: reviewKindEnum("kind").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    status: reviewStatusEnum("status").notNull().default("open"),
    resolvedBy: text("resolved_by"),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("catalog_review_queue_status_idx").on(t.status)],
);
