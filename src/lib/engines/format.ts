/** Hebrew-facing formatting that does not depend on ICU data. */

export function formatAgorot(agorot: number): string {
  const neg = agorot < 0;
  const abs = Math.abs(Math.round(agorot));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const s = frac === 0 ? wholeStr : `${wholeStr}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${s} ₪`;
}

/** dd/MM/yyyy from an ISO date. */
export function formatIsoDateHe(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** dd.MM.yyyy from an ISO date (the app-wide display format). */
export function formatIsoDateDots(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/** dd.M (short, e.g. 15.1) */
export function formatShortDateHe(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(d)}.${Number(m)}`;
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}
