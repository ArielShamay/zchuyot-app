import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { ANTHROPIC_MODEL: "claude-haiku-5-5", ANTHROPIC_API_KEY: undefined } }));

import type { ClaudeLike } from "./claude";
import { toOutputJsonSchema } from "./claude";
import { normalizeBusinessNumber, normalizeCurrency, normalizeDate, normalizeReceipt, toAgorot } from "./normalize";
import { extractReceipt } from "./receipt";
import { modelReceiptSchema, type ModelReceipt } from "./receipt-schema";

const conf = {
  document_type: 0.9,
  provider_name: 0.9,
  provider_business_number: 0.8,
  receipt_number: 0.9,
  issue_date: 0.95,
  total: 0.95,
  vat: 0.9,
  before_vat: 0.9,
  currency: 0.9,
  service_dates: 0.7,
  units_count: 0.6,
  beneficiary_name: 0.5,
  service_description: 0.8,
};

function raw(over: Partial<ModelReceipt> = {}): ModelReceipt {
  return {
    document_type: "invoice_receipt",
    provider_name: "  קליניקת הדוגמה  בע״מ ",
    provider_business_number: "ח.פ. 51-234567-8",
    receipt_number: "10234",
    issue_date: "05/03/2025",
    total: 585.0,
    vat: 85.0,
    before_vat: 500.0,
    currency: 'ש"ח',
    service_dates: ["2025-02-10", "10/02/2025", "bad", "2025-02-17"],
    units_count: 2,
    beneficiary_name: null,
    service_description: "טיפול פיזיותרפיה",
    confidence: conf,
    raw_text: "קבלה 10234",
    ...over,
  };
}

function fakeClient(message: Record<string, unknown> | Error): { client: ClaudeLike; create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async () => {
    if (message instanceof Error) throw message;
    return message;
  });
  return { client: { messages: { create } } as unknown as ClaudeLike, create };
}

const okMessage = (data: unknown, extra: Record<string, unknown> = {}) => ({
  model: "claude-haiku-5-5",
  stop_reason: "end_turn",
  content: [{ type: "text", text: JSON.stringify(data) }],
  ...extra,
});

describe("normalizers", () => {
  it("converts to agorot without float drift", () => {
    expect(toAgorot(585)).toBe(58500);
    expect(toAgorot(19.99)).toBe(1999);
    expect(toAgorot(0.1 + 0.2)).toBe(30);
    expect(toAgorot(null)).toBeNull();
    expect(toAgorot(NaN)).toBeNull();
  });
  it("normalizes dates (day-first) and rejects impossible ones", () => {
    expect(normalizeDate("2025-03-05")).toBe("2025-03-05");
    expect(normalizeDate("05/03/2025")).toBe("2025-03-05");
    expect(normalizeDate("5.3.25")).toBe("2025-03-05");
    expect(normalizeDate("31/02/2025")).toBeNull();
    expect(normalizeDate("1999-01-01")).toBeNull();
    expect(normalizeDate("garbage")).toBeNull();
  });
  it("normalizes business numbers and currency", () => {
    expect(normalizeBusinessNumber("ח.פ. 51-234567-8")).toBe("512345678");
    expect(normalizeBusinessNumber("123")).toBeNull();
    expect(normalizeCurrency('ש"ח')).toBe("ILS");
    expect(normalizeCurrency("₪")).toBe("ILS");
    expect(normalizeCurrency("usd")).toBe("USD");
    expect(normalizeCurrency("???")).toBeNull();
  });
});

describe("normalizeReceipt", () => {
  it("produces agorot, ISO dates, deduped sorted service dates", () => {
    const n = normalizeReceipt(raw());
    expect(n.amounts).toEqual({ total_agorot: 58500, vat_agorot: 8500, before_vat_agorot: 50000 });
    expect(n.issue_date).toBe("2025-03-05");
    expect(n.service_dates).toEqual(["2025-02-10", "2025-02-17"]);
    expect(n.provider_name).toBe("קליניקת הדוגמה בע״מ");
    expect(n.provider_business_number).toBe("512345678");
    expect(n.currency).toBe("ILS");
    expect(n.warnings).toEqual([]);
  });
  it("flags totals that do not add up and lowers amount confidence", () => {
    const n = normalizeReceipt(raw({ total: 600 }));
    expect(n.warnings).toHaveLength(1);
    expect(n.confidence.total).toBeLessThanOrEqual(0.3);
  });
  it("zeroes confidence for unparsable date and clamps out-of-range confidences", () => {
    const n = normalizeReceipt(raw({ issue_date: "יום שלישי", confidence: { ...conf, total: 7, vat: -1 } }));
    expect(n.issue_date).toBeNull();
    expect(n.confidence.issue_date).toBe(0);
    expect(n.confidence.total).toBe(1);
    expect(n.confidence.vat).toBe(0);
  });
});

describe("extractReceipt", () => {
  const pdf = { bytes: Buffer.from("%PDF-1.4 x"), mime: "application/pdf" };
  const png = { bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]), mime: "image/png" };

  it("returns available:false without an API key (no client)", async () => {
    const r = await extractReceipt(png, { client: null });
    expect(r).toMatchObject({ available: false, reason: "no_api_key" });
  });

  it("sends only the file + fixed prompt, a strict json schema, and normalizes the result", async () => {
    const { client, create } = fakeClient(okMessage(raw()));
    const r = await extractReceipt(pdf, { client, model: "claude-haiku-5-5" });
    expect(r.available).toBe(true);
    if (r.available) expect(r.extraction.amounts.total_agorot).toBe(58500);
    const params = create.mock.calls[0]![0] as {
      model: string;
      messages: { content: { type: string }[] }[];
      output_config: { effort?: string; format: { type: string; schema: Record<string, unknown> } };
      temperature?: unknown;
    };
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.messages[0]!.content.map((c) => c.type)).toEqual(["document", "text"]);
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.output_config.effort).toBe("low");
    expect(params.temperature).toBeUndefined();
  });

  it("omits effort for non-5.x models", async () => {
    const { client, create } = fakeClient(okMessage(raw()));
    await extractReceipt(png, { client, model: "claude-haiku-4-5" });
    expect((create.mock.calls[0]![0] as { output_config: { effort?: string } }).output_config.effort).toBeUndefined();
  });

  it("degrades gracefully on refusal, truncation, bad JSON and schema violations", async () => {
    expect(await extractReceipt(png, { client: fakeClient(okMessage({}, { stop_reason: "refusal" })).client })).toMatchObject({ reason: "refused" });
    expect(await extractReceipt(png, { client: fakeClient(okMessage({}, { stop_reason: "max_tokens" })).client })).toMatchObject({ reason: "truncated" });
    expect(await extractReceipt(png, { client: fakeClient({ model: "m", stop_reason: "end_turn", content: [{ type: "text", text: "nope" }] }).client })).toMatchObject({ reason: "invalid_output" });
    expect(await extractReceipt(png, { client: fakeClient(okMessage({ total: 5 })).client })).toMatchObject({ reason: "invalid_output" });
  });

  it("maps SDK errors to api_error without throwing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await extractReceipt(png, { client: fakeClient(new Error("boom with secret receipt text")).client });
    expect(r).toMatchObject({ available: false, reason: "api_error" });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret receipt text");
    spy.mockRestore();
  });

  it("rejects HEIC and oversized images before calling the API", async () => {
    const { client, create } = fakeClient(okMessage(raw()));
    expect(await extractReceipt({ bytes: Buffer.from("x"), mime: "image/heic" }, { client })).toMatchObject({ reason: "unsupported_file" });
    expect(await extractReceipt({ bytes: Buffer.alloc(5 * 1024 * 1024 + 1), mime: "image/jpeg" }, { client })).toMatchObject({ reason: "too_large" });
    expect(create).not.toHaveBeenCalled();
  });
});

describe("toOutputJsonSchema", () => {
  it("is a closed object schema without $schema", () => {
    const s = toOutputJsonSchema(modelReceiptSchema) as { $schema?: string; type: string; additionalProperties: boolean; required: string[] };
    expect(s.$schema).toBeUndefined();
    expect(s.type).toBe("object");
    expect(s.additionalProperties).toBe(false);
    expect(s.required).toContain("raw_text");
  });
});
