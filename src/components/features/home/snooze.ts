/** Device-level snooze for home cards: { [actionId]: "YYYY-MM-DD" } (hidden while today < date). Pure helpers. */
export const SNOOZE_COOKIE = "zh_snooze";

export type SnoozeMap = Record<string, string>;

export function parseSnoozeCookie(raw: string | undefined, today: string): SnoozeMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: SnoozeMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v > today) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Keeps the cookie small: drops expired entries and caps the count. */
export function serializeSnoozeCookie(map: SnoozeMap, today: string): string {
  const live = Object.entries(map)
    .filter(([, v]) => v > today)
    .sort((a, b) => b[1].localeCompare(a[1]))
    .slice(0, 20);
  return JSON.stringify(Object.fromEntries(live));
}

export function isSnoozed(map: SnoozeMap, id: string, today: string): boolean {
  const until = map[id];
  return Boolean(until && today < until);
}
