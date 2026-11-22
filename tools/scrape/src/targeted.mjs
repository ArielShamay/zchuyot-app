// Targeted-list mode helpers (closed URL list; robots.txt override by explicit user decision, one-time, slow).
import fs from 'node:fs';
import { MAIN_HOST } from './config.mjs';
import { normalizeUrl } from './util.mjs';

export const TARGETED_RATE_MS = 3000; // 1 request / 3 s across all hosts
export const MAX_HTML = 120;
export const MAX_PDFS = 80;
const H = (p) => `https://${MAIN_HOST}${p}`;

/** Section index pages (and obvious second-level menus). Only these are fetched during discovery. */
export const INDEX_PAGES = [
  '/medical', '/family', '/transportation', '/housing', '/payments', '/payments/grants', '/rehabilitation',
  '/about/action', '/about/harvot-barzel',
  '/medical/treatment', '/medical/equipment', '/medical/relaxation', '/medical/physical-fitness', '/medical/medicine',
  '/family/education', '/family/grants', '/family/support', '/housing/buying', '/housing/equipment',
  '/payments/receive', '/rehabilitation/study', '/transportation/medical-vehicle',
].map(H);

/** Known entitlement pages named by the user. */
export const KNOWN_PAGES = [
  '/medical/treatment/therapy', '/medical/treatment/alternative', '/medical/treatment/dental-care', '/medical/clinic/expert',
  '/medical/entitlement', '/payments/receive/read-payment', '/payments/sick-leave', '/family/education/participation',
  '/family/support/therapy', '/family/support/family-rights', '/family/support/mentoring', '/medical/physical-fitness/swimming',
  '/medical/equipment/glasses', '/medical/treatment/pedicure', '/medical/relaxation/expenses', '/transportation/driving-lessons',
  '/transportation/fare', '/about/action/personal-area', '/about/action/send-request', '/about/action/cannabis-reclaims',
  '/ContactUs/Pages/default.aspx',
].map(H);

const SECTIONS = ['/medical', '/family', '/transportation', '/housing', '/payments', '/rehabilitation', '/about/action', '/about/harvot-barzel', '/updates'];

/** An entitlement-page candidate linked from an index page: same host, inside a section, no search/news archive. */
export function isCandidate(url) {
  const u = new URL(url);
  if (u.hostname !== MAIN_HOST || u.search) return false;
  if (/\.(pdf|jpg|jpeg|png|gif|svg|css|js|zip|docx?|xlsx?|mp4)$/i.test(u.pathname)) return false;
  if (u.pathname === '/updates') return false; // archive index is skipped; /updates/<id> only if linked from entitlement pages
  return SECTIONS.some((p) => u.pathname === p || u.pathname.startsWith(p + '/'));
}

/** Read the list file: returns {html: string[], pdfs: string[]} (normalised, comments ignored). */
export function readList(file) {
  const html = [], pdfs = [];
  let inPdf = false;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) { if (/^#\s*PDFS\b/i.test(line)) inPdf = true; continue; }
    const n = normalizeUrl(line);
    if (n) (inPdf || /\.pdf$/i.test(new URL(n).pathname) ? pdfs : html).push(n);
  }
  return { html: [...new Set(html)], pdfs: [...new Set(pdfs)] };
}

/** Write the list file with a comment per section. `groups` = [[comment, urls[]], ...] */
export function writeList(file, groups, header) {
  const out = [header];
  for (const [comment, urls] of groups) { out.push('', `# ${comment}`, ...urls); }
  fs.writeFileSync(file, out.join('\n') + '\n', 'utf8');
}
