export const NOTIFY_TIMEZONE = "Asia/Jerusalem";

/** "21:00" / "21:00:00" -> minutes since midnight. Invalid input -> null. */
export function parseTimeOfDay(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Minutes since local midnight in `tz` (DST-aware through Intl). */
export function localMinutes(date: Date, tz: string = NOTIFY_TIMEZONE): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")!.value);
  const m = Number(parts.find((p) => p.type === "minute")!.value);
  return h * 60 + m;
}

/**
 * True when `now` falls inside [start, end) local time. Handles windows wrapping midnight (21:00-08:00).
 * start === end (or unparsable) means "no quiet hours".
 */
export function isQuietHours(now: Date, start: string, end: string, tz: string = NOTIFY_TIMEZONE): boolean {
  const s = parseTimeOfDay(start);
  const e = parseTimeOfDay(end);
  if (s === null || e === null || s === e) return false;
  const cur = localMinutes(now, tz);
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/**
 * The next instant at which quiet hours end (local `end` time), as a Date. Used to schedule deferred sends.
 * Computed by minute arithmetic from `now`; a DST switch inside the window can shift it by up to one hour,
 * which is acceptable for a "deliver after the quiet window" semantic.
 */
export function nextQuietEnd(now: Date, end: string, tz: string = NOTIFY_TIMEZONE): Date {
  const e = parseTimeOfDay(end) ?? 8 * 60;
  const cur = localMinutes(now, tz);
  let delta = (e - cur + 1440) % 1440;
  if (delta === 0) delta = 1440;
  const flooredToMinute = Math.floor(now.getTime() / 60000) * 60000;
  return new Date(flooredToMinute + delta * 60000);
}
