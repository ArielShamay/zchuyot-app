/** Pure date helpers on ISO date strings (YYYY-MM-DD). No Date.now(): callers inject "now". */
export type IsoDate = string;

export const DEFAULT_TZ = "Asia/Jerusalem";

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: unknown): s is IsoDate {
  if (typeof s !== "string") return false;
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function parseIso(s: IsoDate): { y: number; m: number; d: number } {
  const m = ISO_RE.exec(s);
  if (!m) throw new Error(`Invalid ISO date: ${s}`);
  return { y: +m[1], m: +m[2], d: +m[3] };
}

export function fmtIso(y: number, m: number, d: number): IsoDate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function ms(s: IsoDate): number {
  const { y, m, d } = parseIso(s);
  return Date.UTC(y, m - 1, d);
}

/** Calendar date of `now` in the given time zone (default Israel). */
export function todayIso(now: Date, tz: string = DEFAULT_TZ): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The moment to store for an action the user dated `on`: the real current time when `on` is today,
 * otherwise noon of that day (the hour is unknown, so it is never shown for those).
 */
export function momentForDay(on: IsoDate | null | undefined, now: Date = new Date(), tz: string = DEFAULT_TZ): Date {
  if (!on || on === todayIso(now, tz)) return now;
  return new Date(`${on}T12:00:00`);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export function addDays(s: IsoDate, n: number): IsoDate {
  const d = new Date(ms(s) + n * 86_400_000);
  return fmtIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Adds calendar months, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(s: IsoDate, n: number): IsoDate {
  const { y, m, d } = parseIso(s);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmtIso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export const yearOf = (s: IsoDate): number => parseIso(s).y;
export const monthKey = (s: IsoDate): string => s.slice(0, 7);
export const firstOfMonth = (s: IsoDate): IsoDate => `${s.slice(0, 7)}-01`;
export const dayOfMonth = (s: IsoDate): number => parseIso(s).d;

/** Whole years between birth and ref (birthday inclusive). */
export function ageYears(birth: IsoDate, ref: IsoDate): number {
  const b = parseIso(birth);
  const r = parseIso(ref);
  let age = r.y - b.y;
  if (r.m < b.m || (r.m === b.m && r.d < b.d)) age -= 1;
  return age;
}

/** Next date (>= from) on which the given month/day occurs. Feb 29 falls back to Feb 28. */
export function nextOccurrence(from: IsoDate, month: number, day: number): IsoDate {
  const { y } = parseIso(from);
  const make = (yy: number) => fmtIso(yy, month, Math.min(day, daysInMonth(yy, month)));
  const cand = make(y);
  return cand >= from ? cand : make(y + 1);
}

export const compareIso = (a: IsoDate, b: IsoDate): number => (a < b ? -1 : a > b ? 1 : 0);
