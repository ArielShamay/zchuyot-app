import type { IsoDate } from "./dates";

/** VAT (מע"מ) table as DATA. Rates in basis points. First entry applies to any earlier date as well. */
export type VatEntry = { from: IsoDate; rateBp: number };

export const VAT_TABLE: readonly VatEntry[] = [
  { from: "2015-10-01", rateBp: 1700 },
  { from: "2025-01-01", rateBp: 1800 },
];

export function vatRateBpOn(date: IsoDate, table: readonly VatEntry[] = VAT_TABLE): number {
  let rate = table[0].rateBp;
  for (const e of table) if (e.from <= date) rate = e.rateBp;
  return rate;
}

/** amount x (1 + vat), rounded to whole agorot. */
export function addVat(amountAgorot: number, date: IsoDate, table: readonly VatEntry[] = VAT_TABLE): number {
  return Math.round((amountAgorot * (10_000 + vatRateBpOn(date, table))) / 10_000);
}
