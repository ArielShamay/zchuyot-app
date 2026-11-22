import type { UnitMode } from "./types";

type RateLike = { unit: string; subcategory?: string | null };

export function subcategoriesOf(rates: readonly RateLike[] | undefined): string[] {
  return [...new Set((rates ?? []).map((r) => r.subcategory?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "he"));
}

/** Which unit a receipt of this entitlement is counted in, derived from its official rate units. */
export function unitModeOf(rates: readonly RateLike[] | undefined): UnitMode {
  const units = new Set((rates ?? []).map((r) => r.unit));
  if (units.has("per_session") || units.has("per_hour")) return "session";
  if (units.has("per_month")) return "month";
  if (units.has("per_day")) return "day";
  if (units.has("per_night")) return "night";
  return "single";
}

