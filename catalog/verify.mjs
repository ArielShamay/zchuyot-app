// Catalog verifier. Run: `npm run verify` (in tools/scrape) or `node catalog/verify.mjs`.
// 1. Validates every catalog/data/*.json against its JSON Schema (ajv, draft 2020-12).
// 2. Checks every citation.quote_he appears verbatim (whitespace-normalised) in the saved source text from the manifest.
// 3. Checks every non-null rate amount appears in the quote of its citation_id (1,707.18 == 1707.18).
// 4. Checks contact phone/email values appear in their quote. Warns when a source changed since extraction.
// Exit code 1 on any error. / יציאה עם קוד 1 בכל שגיאה.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// ajv lives in tools/scrape/node_modules (the only npm package that owns catalog tooling).
const require = createRequire(path.join(here, '..', 'tools', 'scrape', 'package.json'));
const Ajv2020 = require('ajv/dist/2020').default ?? require('ajv/dist/2020');
const addFormats = require('ajv-formats');

const DATA_DIR = path.join(here, 'data');
const SCHEMA_DIR = path.join(here, 'schema');
const SOURCES_DIR = path.join(here, 'sources');

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`[${file}] ${msg}`);

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const loadSchema = (name) => JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, name), 'utf8'));
const validators = {
  entitlement: ajv.compile(loadSchema('entitlement.schema.json')),
  payslip: ajv.compile(loadSchema('payslip_codes.schema.json')),
  contacts: ajv.compile(loadSchema('contacts.schema.json')),
};

// Manifest index by url and final_url.
const manifestPath = path.join(SOURCES_DIR, 'manifest.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : [];
const byUrl = new Map();
for (const e of manifest) { if (!e.text_path) continue; byUrl.set(e.url, e); if (e.final_url) byUrl.set(e.final_url, e); }

const textCache = new Map();
const normWs = (s) => s.normalize('NFC').replace(/[‎‏‪-‮ ]/g, ' ').replace(/\s+/g, ' ').trim();
function sourceText(entry) {
  if (!textCache.has(entry.text_path)) textCache.set(entry.text_path, normWs(fs.readFileSync(path.join(SOURCES_DIR, entry.text_path), 'utf8')));
  return textCache.get(entry.text_path);
}

/** Numeric tokens in a string, thousands separators removed: "1,707.18" -> 1707.18. */
function numbersIn(s) {
  return [...s.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ''))).filter((n) => Number.isFinite(n));
}

function checkCitation(file, where, c) {
  const entry = byUrl.get(c.url);
  if (!entry) return err(file, `${where}: citation url not in manifest / הכתובת לא נמצאת ב-manifest: ${c.url}`);
  let text;
  try { text = sourceText(entry); } catch { return err(file, `${where}: source text file missing / קובץ טקסט חסר: ${entry.text_path}`); }
  if (!text.includes(normWs(c.quote_he))) err(file, `${where}: quote_he NOT found verbatim in source / הציטוט לא נמצא במקור (${c.url}): "${c.quote_he.slice(0, 80)}"`);
  if (entry.content_sha256 !== c.content_sha256) warnings.push(`[${file}] ${where}: source changed since extraction (hash differs) / המקור השתנה מאז החילוץ: ${c.url}`);
}

function checkEntitlementFile(file, data) {
  const codes = new Set();
  for (const [i, e] of data.entitlements.entries()) {
    const w = `entitlements[${i}] (${e.code})`;
    if (codes.has(e.code)) err(file, `${w}: duplicate code / קוד כפול`);
    codes.add(e.code);
    if (e.area !== data.area) err(file, `${w}: area "${e.area}" differs from file area "${data.area}"`);
    const byId = new Map();
    for (const c of e.citations) {
      if (byId.has(c.id)) err(file, `${w}: duplicate citation id ${c.id}`);
      byId.set(c.id, c);
      checkCitation(file, `${w}.citations[${c.id}]`, c);
    }
    for (const [j, r] of e.rates.entries()) {
      const c = byId.get(r.citation_id);
      if (!c) { err(file, `${w}.rates[${j}]: citation_id "${r.citation_id}" not found / אין ציטוט כזה`); continue; }
      if (r.amount !== null && !numbersIn(c.quote_he).some((n) => Math.abs(n - r.amount) < 1e-9)) {
        err(file, `${w}.rates[${j}]: amount ${r.amount} does not appear in citation ${c.id} quote / הסכום לא מופיע בציטוט`);
      }
    }
    if (e.payslip_code === '') err(file, `${w}: empty payslip_code`);
  }
}

function checkPayslipFile(file, data) {
  const seen = new Set();
  for (const [i, c] of data.codes.entries()) {
    if (seen.has(c.code)) err(file, `codes[${i}]: duplicate code ${c.code}`);
    seen.add(c.code);
    checkCitation(file, `codes[${i}] (${c.code})`, c.citation);
    if (!normWs(c.citation.quote_he).includes(c.code)) err(file, `codes[${i}]: code ${c.code} does not appear in its quote / הקוד לא מופיע בציטוט`);
  }
}

function checkContactsFile(file, data) {
  for (const [i, c] of data.contacts.entries()) {
    checkCitation(file, `contacts[${i}]`, c.citation);
    if (c.kind === 'phone' || c.kind === 'fax' || c.kind === 'email') {
      const strip = (s) => s.replace(/[\s\-–()]/g, '').toLowerCase();
      if (!strip(c.citation.quote_he).includes(strip(c.value))) err(file, `contacts[${i}]: ${c.kind} "${c.value}" does not appear in its quote / הערך לא מופיע בציטוט`);
    }
  }
}

const files = fs.existsSync(DATA_DIR) ? fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json')).sort() : [];
let entitlementCount = 0;
for (const f of files) {
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')); } catch (e) { err(f, `invalid JSON: ${e.message}`); continue; }
  const kind = f === 'payslip_codes.json' ? 'payslip' : f === 'contacts.json' ? 'contacts' : 'entitlement';
  const validate = validators[kind];
  if (!validate(data)) {
    for (const e of validate.errors) err(f, `schema ${e.instancePath || '/'} ${e.message} ${JSON.stringify(e.params)}`);
    continue;
  }
  if (kind === 'entitlement') { entitlementCount += data.entitlements.length; checkEntitlementFile(f, data); }
  else if (kind === 'payslip') checkPayslipFile(f, data);
  else checkContactsFile(f, data);
}

for (const w of warnings) console.warn(`WARN  ${w}`);
if (errors.length) {
  console.error(`\nFAILED: ${errors.length} error(s) in catalog / נכשל: ${errors.length} שגיאות`);
  for (const e of errors) console.error(`ERROR ${e}`);
  process.exit(1);
}
console.log(`OK: ${files.length} data file(s), ${entitlementCount} entitlement(s), ${warnings.length} warning(s) / האימות עבר`);
