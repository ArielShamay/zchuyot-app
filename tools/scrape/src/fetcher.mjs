// Polite HTTP layer: allowlist, robots.txt, 1 req/s global limiter, retries, Playwright fallback.
// There is deliberately NO option to bypass robots.txt or the allowlist.
import robotsParser from 'robots-parser';
import { LIMITS, USER_AGENT } from './config.mjs';
import { isAllowedUrl, sleep } from './util.mjs';

let lastRequestAt = 0;
let intervalMs = LIMITS.minIntervalMs;
// Closed list of URLs for which robots.txt is NOT consulted (explicit user decision, targeted-list mode only).
let overrideUrls = null;

/** Activate the robots override for exactly these URLs and slow the global rate limiter. */
export function enableRobotsOverride(urls, rateMs) {
  overrideUrls = new Set(urls);
  intervalMs = Math.max(intervalMs, rateMs);
}

async function throttle() {
  const wait = lastRequestAt + intervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

const robotsCache = new Map(); // origin -> robots-parser instance | 'allow-all' | 'deny-all'

async function rawFetch(url, { accept } = {}) {
  await throttle();
  return fetch(url, {
    redirect: 'manual',
    headers: { 'User-Agent': USER_AGENT, Accept: accept || '*/*', 'Accept-Language': 'he,en;q=0.5' },
    signal: AbortSignal.timeout(LIMITS.timeoutMs),
  });
}

export async function robotsAllowed(url) {
  const u = new URL(url);
  const origin = u.origin;
  if (u.pathname === '/robots.txt') return true;
  if (overrideUrls && overrideUrls.has(url)) return true; // closed-list override, never a prefix/host match
  if (!robotsCache.has(origin)) {
    let entry = 'allow-all';
    try {
      const res = await rawFetch(`${origin}/robots.txt`, { accept: 'text/plain' });
      if (res.status === 200) {
        const body = await res.text();
        // An HTML page served at /robots.txt (SPA fallback) is not a robots file.
        entry = /<html|<!doctype/i.test(body.slice(0, 200)) ? 'allow-all' : robotsParser(`${origin}/robots.txt`, body);
      } else if (res.status >= 500) entry = 'deny-all'; // be conservative when robots cannot be read
      else await res.arrayBuffer().catch(() => {});
    } catch { entry = 'deny-all'; }
    robotsCache.set(origin, entry);
  }
  const e = robotsCache.get(origin);
  if (e === 'allow-all') return true;
  if (e === 'deny-all') return false;
  return e.isAllowed(url, USER_AGENT) !== false;
}

/** Follow redirects manually so every hop is checked against the allowlist and robots.txt. */
async function guardedGet(url, opts, hops = 0) {
  if (!isAllowedUrl(url)) throw new Error(`domain not in allowlist: ${new URL(url).hostname}`);
  if (!(await robotsAllowed(url))) throw new Error('disallowed by robots.txt');
  const res = await rawFetch(url, opts);
  if ([301, 302, 303, 307, 308].includes(res.status)) {
    const loc = res.headers.get('location');
    if (!loc || hops >= 5) throw new Error('bad or too many redirects');
    await res.arrayBuffer().catch(() => {});
    return guardedGet(new URL(loc, url).toString(), opts, hops + 1);
  }
  return { res, finalUrl: url };
}

/** Fetch with retries/backoff. Returns {status, finalUrl, contentType, buffer, via} or {tooBig}. Throws on hard failures. */
export async function fetchResource(url, { maxBytes = LIMITS.maxHtmlBytes, accept } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= LIMITS.retries; attempt++) {
    try {
      const { res, finalUrl } = await guardedGet(url, { accept });
      if ((res.status >= 500 || res.status === 429) && attempt < LIMITS.retries) {
        await res.arrayBuffer().catch(() => {});
        await sleep(2000 * 2 ** attempt);
        continue;
      }
      const len = Number(res.headers.get('content-length') || 0);
      if (len && len > maxBytes) { await res.body?.cancel(); return { status: res.status, finalUrl, tooBig: len }; }
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length > maxBytes) return { status: res.status, finalUrl, tooBig: buffer.length };
      return { status: res.status, finalUrl, contentType: res.headers.get('content-type') || '', buffer, via: 'fetch' };
    } catch (e) {
      lastErr = e;
      if (/allowlist|robots/.test(e.message)) throw e; // policy refusals are never retried
      if (attempt < LIMITS.retries) await sleep(2000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

let browserPromise;
/** Headless Chromium fallback for pages that block plain fetch. Rate-limited and robots-checked like everything else. */
export async function fetchWithBrowser(url) {
  if (!isAllowedUrl(url)) throw new Error('domain not in allowlist');
  if (!(await robotsAllowed(url))) throw new Error('disallowed by robots.txt');
  const { chromium } = await import('playwright');
  browserPromise ??= chromium.launch({ headless: true });
  const browser = await browserPromise;
  const ctx = await browser.newContext({ userAgent: USER_AGENT, locale: 'he-IL' });
  try {
    const page = await ctx.newPage();
    await throttle();
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    const finalUrl = page.url();
    if (!isAllowedUrl(finalUrl)) throw new Error('redirected outside allowlist');
    const html = await page.content();
    return { status: resp?.status() ?? 0, finalUrl, contentType: 'text/html', buffer: Buffer.from(html, 'utf8'), via: 'playwright' };
  } finally { await ctx.close(); }
}

export async function closeBrowser() {
  if (browserPromise) { try { (await browserPromise).close(); } catch { /* ignore */ } }
}
