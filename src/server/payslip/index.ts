import { extractText, getDocumentProxy } from "unpdf";
import { isClaudeAvailable, type ClaudeLike } from "@/server/ocr/claude";
import { extractPayslipWithClaude } from "./ai";
import { parsePayslipText } from "./text";
import { LOCAL_CONFIDENCE_THRESHOLD, type PayslipResult } from "./types";

export { parsePayslipText, parseAmountToken, detectMonth, fixHebrewOrder, KNOWN_PAYSLIP_CODES } from "./text";
export { extractPayslipWithClaude } from "./ai";
export { LOCAL_CONFIDENCE_THRESHOLD } from "./types";
export type { PayslipResult, PayslipLine } from "./types";

/** Text layer of a PDF (all pages joined by newline). Empty string when there is none or parsing fails. */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  try {
    // unpdf transfers the buffer to its worker: always pass a copy.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } catch {
    return "";
  }
}

/**
 * Parse a monthly payslip PDF.
 * 1. Local text-layer parse (free, private, instant).
 * 2. If the text layer is missing or the parse is weak and Claude is available -> Claude fallback.
 * `needs_ai_fallback` stays true only when a fallback was needed but could not run/succeed (UI then offers manual entry).
 */
export async function parsePayslipPdf(
  bytes: Uint8Array,
  opts: { client?: ClaudeLike | null; model?: string; knownCodes?: readonly string[] } = {},
): Promise<PayslipResult> {
  const text = await extractPdfText(bytes);
  const local = parsePayslipText(text, opts.knownCodes);
  const localResult: PayslipResult = {
    month: local.month,
    lines: local.lines,
    bank_transfer_agorot: local.bank_transfer_agorot,
    confidence: local.confidence,
    needs_ai_fallback: local.confidence < LOCAL_CONFIDENCE_THRESHOLD,
    source: "text",
  };
  if (!localResult.needs_ai_fallback) return localResult;

  const canUseAi = opts.client === undefined ? isClaudeAvailable() : opts.client !== null;
  if (!canUseAi) return localResult;
  const ai = await extractPayslipWithClaude(bytes, opts);
  if (ai && ai.lines.length > 0 && ai.confidence >= localResult.confidence) return ai;
  return localResult;
}
