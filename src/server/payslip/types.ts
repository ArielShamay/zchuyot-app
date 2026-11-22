import type { PayslipLine } from "./text";

export type { PayslipLine };

export type PayslipResult = {
  /** YYYY-MM when detected. */
  month?: string;
  lines: PayslipLine[];
  /** "העברה לבנק" net amount. */
  bank_transfer_agorot?: number;
  /** 0..1. Local parse is capped below 1; AI fallback is capped at 0.85. Always have the user confirm. */
  confidence: number;
  /** True when the local parse is weak AND no AI result replaced it (e.g. no API key). */
  needs_ai_fallback: boolean;
  source: "text" | "ai";
};

/** Below this the local text parse is considered unreliable. */
export const LOCAL_CONFIDENCE_THRESHOLD = 0.7;
