# Catalog record format / פורמט רשומות הקטלוג

Extraction agents write ONLY from saved snapshots in `catalog/sources/` (see `manifest.json`). No unofficial numbers. A figure not published officially is `amount: null` (UI: "לא פורסם באתר הרשמי"). Never invent values.

## Files

| File | Schema |
|---|---|
| `catalog/data/<area>.json` (area = mental, medical, children, family_events, vehicle, housing, household, grants_payments, rehab_studies, process) | `entitlement.schema.json` |
| `catalog/data/payslip_codes.json` | `payslip_codes.schema.json` |
| `catalog/data/contacts.json` | `contacts.schema.json` |

`catalog/data/_example.json` is an empty valid file (delete when real data exists).

## `<area>.json`

```json
{
  "area": "mental",
  "generated_at": "2026-11-18T10:00:00Z",
  "entitlements": [
    {
      "code": "psychotherapy-refund",
      "name_he": "...", "area": "mental", "payment_model": "claim_refund",
      "summary_he": "...", "eligibility_he": "...",
      "eligibility_rules": { "min_disability_percent": 10, "injury_types": ["mental", "ptsd"], "requires_benefit_types": ["tagmul"] },
      "rates": [
        { "label_he": "...", "amount": 1707.18, "currency": "ILS", "unit": "per_month", "vat": "unknown", "subcategory": "...", "citation_id": "c1" }
      ],
      "required_documents_he": ["..."], "how_to_apply_he": "...", "submission_channel": "personal_area",
      "deadline_he": "...", "deadline_rule": { "type": "months_after_event", "value": 12 },
      "prior_approval_required": null,
      "citations": [ { "id": "c1", "url": "https://shikum.mod.gov.il/...", "quote_he": "verbatim text", "fetched_at": "...", "content_sha256": "<manifest entry hash>" } ],
      "verified": false
    }
  ]
}
```

Field notes:

- `code`: stable English kebab-case, unique per file. Never rename once published (the app seeds by code).
- `payment_model`: `claim_refund` (א), `direct_provider` (ב), `annual_wallet` (ג), `automatic_grant` (ד), `passive_discount` (ה), `loan_or_large_grant` (ו), `event_grant` (ז).
- `eligibility_rules`: all keys optional. `injury_types` and `requires_benefit_types` are any-of. Put anything not expressible in `notes` and in `eligibility_he`.
- `rates[].amount`: number or `null`. Every non-null amount MUST appear in the quote of `citation_id` (thousands separators ignored). One rate per distinct price (per therapist type, per year, ...); use `valid_from`/`valid_to` when the page gives dates.
- `citations[].url`: must equal `url` or `final_url` of a manifest entry. `content_sha256` is copied from that manifest entry. `quote_he` must be a verbatim substring of the entry's `text_path` file (whitespace is normalised; do not paraphrase, do not stitch separate passages with "..."). Keep quotes short and specific (one sentence, or one table row such as `שם | סכום`).
- `verified` is always `false` from extraction; humans flip it later.
- `pays_in_month` (1-12) only for `automatic_grant`; `payslip_code` when the official page names the code.

## `payslip_codes.json`
`{generated_at, codes: [{code: "008", label_he, description_he?, citation}]}` — the code must appear inside the quote.

## `contacts.json`
`{generated_at, contacts: [{label_he, kind: phone|fax|email|url|address, value, hours_he?, district?, citation}]}` — phone/fax/email values must appear in the quote (spaces and hyphens ignored).

## Verification
From `tools/scrape`: `npm run verify` (or `node catalog/verify.mjs`). Checks: schema, quote in snapshot, amount in quote, duplicate codes, contact values. Warns when the source changed since extraction (hash differs). Non-zero exit on error.

## Source snapshots
`catalog/sources/manifest.json` entries: `{url, final_url, title, type, fetched_at, http_status, content_sha256, raw_path, text_path, bytes, no_text?, error?}`. For HTML, `content_sha256` is the SHA-256 of the extracted text (stable against build-id noise); for PDFs, of the file bytes. Changes between runs are logged in `changes.json`. Snapshots whose fetch failed have `error` and no `text_path` — extraction agents must skip them.
