import { z } from "zod";

/** Zod mirror of catalog/schema/*.schema.json (keep in sync; the JSON schemas are the contract with the extraction agents). */

export const AREAS = ["mental", "medical", "children", "family_events", "vehicle", "housing", "household", "grants_payments", "rehab_studies", "process"] as const;
export const PAYMENT_MODELS = ["claim_refund", "direct_provider", "annual_wallet", "automatic_grant", "passive_discount", "loan_or_large_grant", "event_grant"] as const;
export const RATE_UNITS = ["per_session", "per_hour", "per_month", "per_year", "one_time", "percent", "per_day", "per_night"] as const;
export const INJURY = ["mental", "ptsd", "head", "limbs", "back", "vision", "hearing", "other"] as const;
export const BENEFITS = ["tagmul", "nitzrach", "tagam"] as const;
export const CHANNELS = ["personal_area", "email", "mail", "district_clinic", "app", "automatic", "provider", "other"] as const;

const sha = z.string().regex(/^[0-9a-f]{64}$/);
const dateTime = z.iso.datetime({ offset: true });
const isoDate = z.iso.date();

export const citationSchema = z.strictObject({
  id: z.string().min(1),
  url: z.url(),
  quote_he: z.string().min(3),
  fetched_at: dateTime,
  content_sha256: sha,
});

/** contacts / payslip codes: citation id is optional there */
export const looseCitationSchema = z.strictObject({
  id: z.string().optional(),
  url: z.url(),
  quote_he: z.string().min(3),
  fetched_at: dateTime,
  content_sha256: sha,
});

export const rateSchema = z.strictObject({
  label_he: z.string().min(1),
  amount: z.number().nullable(),
  currency: z.literal("ILS"),
  unit: z.enum(RATE_UNITS),
  vat: z.enum(["included", "excluded", "unknown"]),
  subcategory: z.string().optional(),
  valid_from: isoDate.optional(),
  valid_to: isoDate.optional(),
  citation_id: z.string().min(1),
});

export const eligibilityRulesSchema = z.strictObject({
  min_disability_percent: z.number().min(0).max(100).nullable().optional(),
  min_disability_percent_pre1996: z.number().min(0).max(100).nullable().optional(),
  injury_types: z.array(z.enum(INJURY)).optional(),
  requires_special_rating_100plus: z.boolean().optional(),
  requires_benefit_types: z.array(z.enum(BENEFITS)).optional(),
  child_age_min: z.number().min(0).nullable().optional(),
  child_age_max: z.number().min(0).nullable().optional(),
  notes: z.string().optional(),
});

export const deadlineRuleSchema = z.strictObject({
  type: z.enum(["months_after_event", "fixed_date", "date_range"]),
  value: z.union([z.number().int().min(0), z.string(), z.strictObject({ from: z.string(), to: z.string() })]),
});

export const entitlementSchema = z
  .strictObject({
    code: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name_he: z.string().min(1),
    area: z.enum(AREAS),
    payment_model: z.enum(PAYMENT_MODELS),
    summary_he: z.string().min(1),
    eligibility_he: z.string(),
    eligibility_rules: eligibilityRulesSchema,
    rates: z.array(rateSchema),
    required_documents_he: z.array(z.string()),
    how_to_apply_he: z.string(),
    submission_channel: z.enum(CHANNELS),
    deadline_he: z.string().optional(),
    deadline_rule: deadlineRuleSchema.optional(),
    pays_in_month: z.number().int().min(1).max(12).optional(),
    payslip_code: z.string().optional(),
    prior_approval_required: z.boolean().nullable(),
    citations: z.array(citationSchema).min(1),
    verified: z.literal(false),
    notes_he: z.string().optional(),
  })
  .superRefine((e, ctx) => {
    const ids = e.citations.map((c) => c.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "duplicate citation ids", path: ["citations"] });
    e.rates.forEach((r, i) => {
      if (!ids.includes(r.citation_id)) ctx.addIssue({ code: "custom", message: `unknown citation_id ${r.citation_id}`, path: ["rates", i, "citation_id"] });
    });
  });

export const entitlementFileSchema = z.strictObject({
  $schema: z.string().optional(),
  area: z.enum(AREAS),
  generated_at: dateTime,
  entitlements: z.array(entitlementSchema),
});

export const payslipCodesFileSchema = z.strictObject({
  $schema: z.string().optional(),
  generated_at: dateTime,
  codes: z.array(
    z.strictObject({
      code: z.string().regex(/^[0-9]{2,4}$/),
      label_he: z.string().min(1),
      description_he: z.string().optional(),
      citation: looseCitationSchema,
    }),
  ),
});

export const contactsFileSchema = z.strictObject({
  $schema: z.string().optional(),
  generated_at: dateTime,
  contacts: z.array(
    z.strictObject({
      label_he: z.string().min(1),
      kind: z.enum(["phone", "fax", "email", "url", "address"]),
      value: z.string().min(1),
      hours_he: z.string().optional(),
      district: z.string().optional(),
      citation: looseCitationSchema,
    }),
  ),
});

export type EntitlementFile = z.infer<typeof entitlementFileSchema>;
export type EntitlementRecord = z.infer<typeof entitlementSchema>;
export type PayslipCodesFile = z.infer<typeof payslipCodesFileSchema>;
export type ContactsFile = z.infer<typeof contactsFileSchema>;
