// Text extraction for HTML (main content, tables kept as readable rows) and PDF.
import * as cheerio from 'cheerio';
import { getDocumentProxy, extractText } from 'unpdf';

const BLOCK = new Set(['p', 'div', 'section', 'article', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'br', 'tr', 'table', 'dl', 'dt', 'dd', 'blockquote', 'details', 'summary', 'main', 'form', 'fieldset', 'legend']);
const DROP = 'script,style,noscript,svg,template,iframe,header,footer,nav,[role="navigation"],[aria-hidden="true"],.userway,#userway';

const clean = (s) => s.replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

function walk($, node, out) {
  if (node.type === 'text') { out.push(node.data); return; }
  if (node.type !== 'tag') return;
  const name = node.name.toLowerCase();
  if (name === 'tr') {
    const cells = $(node).children('td,th').map((_, c) => clean(textOf($, c).replace(/\n+/g, ' '))).get();
    out.push('\n' + cells.filter(Boolean).join(' | ') + '\n');
    return;
  }
  if (name === 'br') { out.push('\n'); return; }
  const isBlock = BLOCK.has(name);
  if (isBlock) out.push('\n');
  for (const c of node.children || []) walk($, c, out);
  if (isBlock) out.push('\n');
}
function textOf($, node) { const out = []; walk($, node, out); return out.join(''); }

export function extractHtml(html, baseUrl) {
  const $ = cheerio.load(html);
  const title = clean($('title').first().text()) || clean($('h1').first().text()) || '';
  // Collect links before stripping navigation so discovery still sees them.
  const links = [];
  $('a[href]').each((_, a) => {
    try { links.push(new URL($(a).attr('href'), baseUrl).toString()); } catch { /* ignore */ }
  });
  $(DROP).remove();
  const root = $('main').first().length ? $('main').first() : $('body').first();
  const text = clean(textOf($, root.get(0)));
  return { title, text, links };
}

export async function extractPdf(buffer) {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text, totalPages } = await extractText(pdf, { mergePages: true });
  const t = (Array.isArray(text) ? text.join('\n') : text).replace(/\r/g, '');
  const cleaned = clean(t);
  // Fewer than ~5 non-space chars per page on average => treat as scanned / no text layer.
  const noText = cleaned.replace(/\s/g, '').length < 5 * Math.max(1, totalPages);
  let title = '';
  try { const m = await pdf.getMetadata(); title = (m?.info?.Title || '').toString().trim(); } catch { /* ignore */ }
  return { text: cleaned, pages: totalPages, noText, title };
}

/** Heuristic WAF / JS-challenge detection. */
export function looksBlocked(status, body) {
  if (status === 403 || status === 429 || status === 503) return true;
  const s = (body || '').slice(0, 4000).toLowerCase();
  return s.length < 4000 && /incapsula|_incapsula_resource|access denied|just a moment|captcha|enable javascript|challenge-platform/.test(s);
}
