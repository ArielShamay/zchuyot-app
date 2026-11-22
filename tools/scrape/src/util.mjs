import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { ALLOWED_HOSTS } from './config.mjs';

export const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Canonical form of a URL for de-duplication (no hash, no trailing slash). */
export function normalizeUrl(input, base) {
  let u;
  try { u = new URL(input, base); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  u.protocol = 'https:';
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.toString();
}

export function isAllowedUrl(url) {
  try { return ALLOWED_HOSTS.has(new URL(url).hostname.toLowerCase()); } catch { return false; }
}

export async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

/** Atomic JSON write (temp file + rename). */
export async function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, file);
}
