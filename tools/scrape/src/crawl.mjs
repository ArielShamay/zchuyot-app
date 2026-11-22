// CLI entry point.
//   npm run crawl                 full incremental crawl from the seeds
//   npm run crawl -- --url <u>    fetch a single URL (no link following)
//   npm run crawl -- --check      re-fetch every known URL, report changed hashes (no discovery)
//   Targeted-list mode (robots.txt override for a CLOSED list, by explicit user decision; both flags required):
//   npm run crawl -- --discover-targeted-list targeted-urls.txt --override-robots-for-list   (index pages -> writes the list)
//   npm run crawl -- --targeted-list targeted-urls.txt --override-robots-for-list            (fetch exactly the list)
//   npm run crawl -- --targeted-list targeted-urls.txt --override-robots-for-list --check    (re-fetch only the list)
// Options: --max-pages N  --max-pdfs N  --depth N  --refresh-pdfs
import fs from 'node:fs/promises';
import nodeFs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_HOSTS, CHANGES_PATH, LIMITS, MAIN_HOST, MANIFEST_PATH, RAW_DIR, SECTION_PREFIXES, SEEDS, SOURCES_DIR, TEXT_DIR,
} from './config.mjs';
import { closeBrowser, enableRobotsOverride, fetchResource, fetchWithBrowser } from './fetcher.mjs';
import { INDEX_PAGES, KNOWN_PAGES, MAX_HTML, MAX_PDFS, TARGETED_RATE_MS, isCandidate, readList, writeList } from './targeted.mjs';
import { extractHtml, extractPdf, looksBlocked } from './extract.mjs';
import { isAllowedUrl, normalizeUrl, readJson, sha1, sha256, writeJson } from './util.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
if (opt('max-pages')) LIMITS.maxPages = Number(opt('max-pages'));
if (opt('max-pdfs')) LIMITS.maxPdfs = Number(opt('max-pdfs'));
if (opt('depth')) LIMITS.maxDepth = Number(opt('depth'));

const manifestArr = await readJson(MANIFEST_PATH, []);
const manifest = new Map(manifestArr.map((e) => [e.url, e]));
const changes = await readJson(CHANGES_PATH, []);
const runChanges = [];
const stats = { pages: 0, pdfs: 0, failed: 0, changed: 0, new: 0, unchanged: 0, skipped: 0, refused: 0 };

await fs.mkdir(RAW_DIR, { recursive: true });
await fs.mkdir(TEXT_DIR, { recursive: true });

const isPdfUrl = (u) => /\.pdf(\?|$)/i.test(new URL(u).pathname + new URL(u).search);
const inSection = (u) => {
  const x = new URL(u);
  return x.hostname === MAIN_HOST && SECTION_PREFIXES.some((p) => x.pathname === p || x.pathname.startsWith(p + '/'));
};
/** Should this discovered link be followed as an HTML page? */
const followHtml = (u) => {
  const x = new URL(u);
  if (!ALLOWED_HOSTS.has(x.hostname) || x.hostname !== MAIN_HOST) return false;
  if (x.pathname.startsWith('/search') || /\.(jpg|jpeg|png|gif|svg|css|js|zip|docx?|xlsx?|pptx?|mp4|mp3)$/i.test(x.pathname)) return false;
  return inSection(u) || x.pathname === '/';
};
/** Should this discovered link be downloaded as a PDF? Any allowlisted host. */
const wantPdf = (u) => isAllowedUrl(u) && isPdfUrl(u);

async function save(url, type, fetched, extracted) {
  const id = sha1(url);
  const ext = type === 'pdf' ? 'pdf' : 'html';
  const rawRel = `raw/${id}.${ext}`;
  const textRel = `text/${id}.txt`;
  await fs.writeFile(path.join(SOURCES_DIR, rawRel), fetched.buffer);
  await fs.writeFile(path.join(SOURCES_DIR, textRel), extracted.text, 'utf8');
  return { rawRel, textRel };
}

/** Fetch + extract + store one URL, update manifest and change log. Returns discovered links. */
async function processUrl(url, type) {
  const prev = manifest.get(url);
  const now = new Date().toISOString();
  const fail = (error, extra = {}) => {
    stats.failed++;
    if (/robots|allowlist/.test(error)) stats.refused++;
    console.log(`  FAIL ${url}: ${error}`);
    // Never overwrite a previously good snapshot with an error; just annotate it.
    if (prev && !prev.error) manifest.set(url, { ...prev, last_error: error, last_error_at: now });
    else manifest.set(url, { url, final_url: null, title: '', type, fetched_at: now, http_status: extra.status ?? null, content_sha256: null, raw_path: null, text_path: null, bytes: 0, error });
    return [];
  };
  let f;
  try {
    f = await fetchResource(url, { maxBytes: type === 'pdf' ? LIMITS.maxPdfBytes : LIMITS.maxHtmlBytes, accept: type === 'pdf' ? 'application/pdf,*/*' : 'text/html,*/*' });
    if (f.tooBig) { stats.skipped++; return fail(`too large (${f.tooBig} bytes)`, { status: f.status }); }
    if (type === 'html' && looksBlocked(f.status, f.buffer.toString('utf8'))) {
      console.log(`  blocked via fetch (${f.status}), trying Playwright: ${url}`);
      const b = await fetchWithBrowser(url);
      if (looksBlocked(b.status, b.buffer.toString('utf8'))) return fail(`blocked (http ${b.status}) even with Playwright`, { status: b.status });
      f = b;
    }
  } catch (e) { return fail(e.message); }
  if (f.status >= 400) return fail(`http ${f.status}`, { status: f.status });
  if (!isAllowedUrl(f.finalUrl)) return fail('final URL outside allowlist');

  const isPdf = type === 'pdf' || /pdf/i.test(f.contentType);
  let ex, links = [], hash;
  try {
    if (isPdf) { const p = await extractPdf(f.buffer); ex = { text: p.text, title: p.title || decodeURIComponent(path.basename(new URL(url).pathname)), noText: p.noText }; hash = sha256(f.buffer); }
    else { const h = extractHtml(f.buffer.toString('utf8'), f.finalUrl); ex = { text: h.text, title: h.title }; links = h.links; hash = sha256(Buffer.from(h.text, 'utf8')); }
  } catch (e) { return fail(`extraction failed: ${e.message}`, { status: f.status }); }

  const { rawRel, textRel } = await save(url, isPdf ? 'pdf' : 'html', f, ex);
  const entry = { url, final_url: f.finalUrl, title: ex.title, type: isPdf ? 'pdf' : 'html', fetched_at: now, http_status: f.status,
    content_sha256: hash, raw_path: rawRel, text_path: textRel, bytes: f.buffer.length, via: f.via };
  if (ex.noText) entry.no_text = true;
  manifest.set(url, entry);
  isPdf ? stats.pdfs++ : stats.pages++;
  if (!prev || prev.error) stats.new++;
  else if (prev.content_sha256 !== hash) {
    stats.changed++;
    const c = { url, changed_at: now, previous_sha256: prev.content_sha256, new_sha256: hash, previous_fetched_at: prev.fetched_at };
    runChanges.push(c); changes.push(c);
  } else stats.unchanged++;
  console.log(`  ok ${isPdf ? 'pdf ' : 'html'} ${ex.text.length}ch ${url}${ex.noText ? ' [no_text]' : ''}`);
  return links;
}

async function flush() {
  await writeJson(MANIFEST_PATH, [...manifest.values()]);
  await writeJson(CHANGES_PATH, changes);
}

/** sitemap.xml of the main host (only fetched if robots.txt allows it). */
async function sitemapUrls() {
  try {
    const f = await fetchResource(`https://${MAIN_HOST}/sitemap.xml`, { accept: 'application/xml,*/*' });
    if (f.status !== 200 || !f.buffer) return [];
    return [...f.buffer.toString('utf8').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => normalizeUrl(m[1])).filter((u) => u && followHtml(u));
  } catch (e) { console.log(`sitemap not used: ${e.message}`); return []; }
}

const OVERRIDE_BANNER = () => console.log(`*** ROBOTS.TXT OVERRIDE ACTIVE for the closed URL list only, by explicit user decision, ${new Date().toISOString().slice(0, 10)}. Rate: 1 request / ${TARGETED_RATE_MS / 1000}s. Allowlist and generic User-Agent unchanged. ***`);

/** Step 1 of targeted mode: fetch only the section index pages, collect depth-1 candidate links, write the closed list. */
async function discoverTargetedList(file) {
  enableRobotsOverride(INDEX_PAGES, TARGETED_RATE_MS);
  const found = new Map(); // url -> first index page it was linked from
  const okIndex = [];
  for (const u of INDEX_PAGES) {
    console.log(`[index] ${u}`);
    const links = await processUrl(u, 'html');
    if (manifest.get(u)?.raw_path) okIndex.push(u);
    for (const l of links) { const n = normalizeUrl(l); if (n && isCandidate(n) && !found.has(n)) found.set(n, u); }
  }
  const taken = new Set([...KNOWN_PAGES, ...okIndex]);
  const discovered = [...found.keys()].filter((u) => !taken.has(u) && !INDEX_PAGES.includes(u));
  const room = Math.max(0, MAX_HTML - taken.size);
  const kept = discovered.slice(0, room);
  if (discovered.length > room) console.log(`List capped at ${MAX_HTML}: dropped ${discovered.length - room} candidates`);
  const bySection = new Map();
  for (const u of kept) { const sec = new URL(u).pathname.split('/')[1] || 'root'; (bySection.get(sec) ?? bySection.set(sec, []).get(sec)).push(u); }
  writeList(file, [
    ['Section index pages (fetched for discovery)', okIndex],
    ['Known entitlement pages (named by the user)', KNOWN_PAGES],
    ...[...bySection].map(([sec, urls]) => [`Entitlement pages linked directly from the index pages: /${sec}`, urls]),
  ], `# Closed URL list for targeted fetch (robots.txt override by user decision). Generated ${new Date().toISOString()}. HTML cap ${MAX_HTML}, PDF cap ${MAX_PDFS}.
# Nothing outside this file is ever fetched in targeted mode.`);
  console.log(`Wrote ${taken.size + kept.length} URLs to ${file}`);
}

/** Step 2 of targeted mode: fetch exactly the list (+ PDFs linked from it; added to the list file before they are fetched). */
async function runTargetedList(file, check) {
  let { html, pdfs } = readList(file);
  enableRobotsOverride([...html, ...pdfs], TARGETED_RATE_MS);
  console.log(`${html.length} HTML URLs, ${pdfs.length} PDF URLs in list`);
  const pdfLinks = new Set();
  let i = 0;
  for (const u of html) {
    console.log(`[${++i}/${html.length}] ${u}`);
    for (const l of await processUrl(u, 'html')) { const n = normalizeUrl(l); if (n && wantPdf(n)) pdfLinks.add(n); }
  }
  if (!check && pdfs.length === 0 && pdfLinks.size) {
    pdfs = [...pdfLinks].slice(0, MAX_PDFS);
    nodeFs.appendFileSync(file, `
# PDFS directly linked from the pages above (appended ${new Date().toISOString()}, cap ${MAX_PDFS}; ${pdfLinks.size} found)
${pdfs.join(String.fromCharCode(10))}
`, 'utf8');
    enableRobotsOverride([...html, ...pdfs], TARGETED_RATE_MS);
  }
  i = 0;
  for (const u of pdfs) { console.log(`[pdf ${++i}/${pdfs.length}] ${u}`); await processUrl(u, 'pdf'); }
  if (check) {
    console.log(runChanges.length ? `CHANGED (${runChanges.length}):` : 'No changes detected.');
    for (const c of runChanges) console.log(`  ${c.url}
    ${c.previous_sha256} -> ${c.new_sha256}`);
  }
}

async function main() {
  const t0 = Date.now();
  const discoverFile = opt('discover-targeted-list');
  const listFile = opt('targeted-list');
  if (flag('override-robots-for-list') && !discoverFile && !listFile) { console.error('--override-robots-for-list only works with --targeted-list or --discover-targeted-list'); process.exitCode = 2; return; }
  if ((discoverFile || listFile) && !flag('override-robots-for-list')) { console.error('Targeted-list mode requires BOTH --targeted-list <file> and --override-robots-for-list'); process.exitCode = 2; return; }
  if (discoverFile || listFile) {
    OVERRIDE_BANNER();
    if (discoverFile) await discoverTargetedList(path.resolve(discoverFile));
    else await runTargetedList(path.resolve(listFile), flag('check'));
  } else if (opt('url')) {
    const u = normalizeUrl(opt('url'));
    if (!u || !isAllowedUrl(u)) { console.error(`Refused: ${opt('url')} is not an allowlisted https URL`); process.exitCode = 2; return; }
    await processUrl(u, isPdfUrl(u) ? 'pdf' : 'html');
  } else if (flag('check')) {
    const known = [...manifest.values()].filter((e) => e.raw_path).map((e) => ({ url: e.url, type: e.type }));
    console.log(`Checking ${known.length} known URLs...`);
    for (const k of known) await processUrl(k.url, k.type);
    console.log(runChanges.length ? `CHANGED (${runChanges.length}):` : 'No changes detected.');
    for (const c of runChanges) console.log(`  ${c.url}\n    ${c.previous_sha256} -> ${c.new_sha256}`);
  } else {
    const queue = SEEDS.map((u) => ({ url: normalizeUrl(u), depth: 0 }));
    for (const u of await sitemapUrls()) queue.push({ url: u, depth: 1 });
    const seen = new Set(queue.map((q) => q.url));
    let pdfCount = 0;
    while (queue.length) {
      const { url, depth } = queue.shift();
      const pdf = isPdfUrl(url);
      if (pdf) {
        if (pdfCount >= LIMITS.maxPdfs) continue;
        pdfCount++;
        const prev = manifest.get(url);
        if (prev && prev.raw_path && !flag('refresh-pdfs')) { stats.unchanged++; continue; } // PDFs rarely change; incremental skip
        console.log(`[pdf ${pdfCount}] ${url}`);
      } else {
        if (stats.pages + stats.failed >= LIMITS.maxPages + LIMITS.maxPdfs) break;
        if (stats.pages >= LIMITS.maxPages) continue;
        console.log(`[d${depth} q${queue.length}] ${url}`);
      }
      const links = await processUrl(url, pdf ? 'pdf' : 'html');
      if (stats.failed >= 25 && stats.pages + stats.pdfs === 0) { console.log('Aborting: many failures and nothing fetched.'); break; }
      if (!pdf && depth < LIMITS.maxDepth) {
        for (const l of links) {
          const n = normalizeUrl(l);
          if (!n || seen.has(n)) continue;
          if (wantPdf(n) || followHtml(n)) { seen.add(n); queue.push({ url: n, depth: depth + 1 }); }
        }
      }
      if ((stats.pages + stats.pdfs) % 25 === 0) await flush();
    }
  }
  await flush();
  await closeBrowser();
  console.log('\nDone in', Math.round((Date.now() - t0) / 1000), 's', JSON.stringify(stats));
  console.log('Manifest:', MANIFEST_PATH);
}

main().catch(async (e) => { console.error(e); await flush().catch(() => {}); await closeBrowser(); process.exit(1); });
