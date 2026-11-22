// Central configuration for the official-source crawler.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..', '..');
export const SOURCES_DIR = path.join(ROOT, 'catalog', 'sources');
export const RAW_DIR = path.join(SOURCES_DIR, 'raw');
export const TEXT_DIR = path.join(SOURCES_DIR, 'text');
export const MANIFEST_PATH = path.join(SOURCES_DIR, 'manifest.json');
export const CHANGES_PATH = path.join(SOURCES_DIR, 'changes.json');

export const USER_AGENT = 'zchuyot-app-catalog-bot/1.0';

/** Only these hosts may ever be requested. Anything else is refused. */
export const ALLOWED_HOSTS = new Set([
  'shikum.mod.gov.il', 'shikum-umb.mod.gov.il', 'mod.gov.il', 'www.mod.gov.il',
  'gov.il', 'www.gov.il', 'govforms.gov.il', 'mevaker.gov.il',
  'library.mevaker.gov.il', 'main.knesset.gov.il',
]);

export const MAIN_HOST = 'shikum.mod.gov.il';
/** Sections of the main site that are crawled (HTML link-following stays inside these). */
export const SECTION_PREFIXES = [
  '/medical', '/family', '/transportation', '/housing', '/payments',
  '/rehabilitation', '/about/action', '/updates', '/about/harvot-barzel',
];
export const SEEDS = SECTION_PREFIXES.map((p) => `https://${MAIN_HOST}${p}`);

export const LIMITS = {
  maxPages: 600,
  maxPdfs: 150,
  maxDepth: 6,
  maxPdfBytes: 20 * 1024 * 1024,
  maxHtmlBytes: 8 * 1024 * 1024,
  minIntervalMs: 1000, // 1 request/second, global
  timeoutMs: 30000,
  retries: 3,
};
