import { z } from "zod";

/**
 * Shape the MODEL must return. Every field is nullable: "unknown" is a valid answer.
 * Amounts are decimals in major units (shekels) as printed on the document; we convert to agorot.
 * No min/max/format keywords here: structured outputs reject unsupported JSON-Schema keywords.
 */
const nz = <T extends z.ZodType>(t: T) => t.nullable();

export const modelReceiptSchema = z.object({
  document_type: z.enum(["receipt", "tax_invoice", "invoice_receipt", "other"]),
  provider_name: nz(z.string()),
  provider_business_number: nz(z.string()),
  receipt_number: nz(z.string()),
  issue_date: nz(z.string()),
  total: nz(z.number()),
  vat: nz(z.number()),
  before_vat: nz(z.number()),
  currency: nz(z.string()),
  service_dates: z.array(z.string()),
  units_count: nz(z.number()),
  beneficiary_name: nz(z.string()),
  service_description: nz(z.string()),
  confidence: z.object({
    document_type: z.number(),
    provider_name: z.number(),
    provider_business_number: z.number(),
    receipt_number: z.number(),
    issue_date: z.number(),
    total: z.number(),
    vat: z.number(),
    before_vat: z.number(),
    currency: z.number(),
    service_dates: z.number(),
    units_count: z.number(),
    beneficiary_name: z.number(),
    service_description: z.number(),
  }),
  raw_text: z.string(),
});
export type ModelReceipt = z.infer<typeof modelReceiptSchema>;

export type ReceiptField = keyof ModelReceipt["confidence"];

/** Normalized output handed to feature code. Money in agorot (integer), dates ISO yyyy-mm-dd. */
export type ReceiptExtraction = {
  document_type: "receipt" | "tax_invoice" | "invoice_receipt" | "other";
  provider_name: string | null;
  /** Digits only (ח.פ. / ע.מ. / ת.ז. of the business), 7-9 digits. */
  provider_business_number: string | null;
  receipt_number: string | null;
  issue_date: string | null;
  amounts: { total_agorot: number | null; vat_agorot: number | null; before_vat_agorot: number | null };
  /** ISO 4217 when recognised (ILS for ₪/ש"ח), else null. */
  currency: string | null;
  service_dates: string[];
  units_count: number | null;
  beneficiary_name: string | null;
  service_description: string | null;
  /** 0..1 per field. */
  confidence: Record<ReceiptField, number>;
  /** Human-readable notes in Hebrew (e.g. totals that do not add up). Safe to show. */
  warnings: string[];
  raw_text: string;
};

export type OcrFailureReason =
  | "no_api_key"
  | "unsupported_file"
  | "too_large"
  | "timeout"
  | "rate_limited"
  | "refused"
  | "truncated"
  | "invalid_output"
  | "api_error";

export type OcrResult =
  | { available: true; extraction: ReceiptExtraction; model: string }
  | { available: false; reason: OcrFailureReason; message: string };
