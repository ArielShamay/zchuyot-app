/**
 * Minimal visual reordering for Hebrew lines in a right-to-left paragraph (pdf-lib draws glyphs left-to-right in
 * string order and does no bidi). A deliberate subset of the Unicode bidi algorithm that covers receipt covers:
 *
 *  - Hebrew letters are strong RTL; Latin letters and digits are strong LTR.
 *  - Numbers keep their digits LTR, including inner separators ( . , : / - ) as in 1,234.50 / 05.03.2026 / 2026-11,
 *    and an immediately preceding sign (-12.50), so they never get mirrored.
 *  - Neutrals (spaces, punctuation, dashes) between two LTR characters stay LTR, anywhere else they follow the RTL base.
 *  - RTL runs are reversed (combining points / nikud stay attached to their base letter), mirrored brackets are swapped,
 *    then the sequence of runs is reversed.
 *
 * Output is the string in visual left-to-right order, ready to be drawn from the left edge.
 */

type Dir = "R" | "L" | "N";

const isHebrew = (cp: number) => (cp >= 0x0590 && cp <= 0x05ff) || (cp >= 0xfb1d && cp <= 0xfb4f);
const isMark = (cp: number) => (cp >= 0x0591 && cp <= 0x05bd) || cp === 0x05bf || cp === 0x05c1 || cp === 0x05c2 || cp === 0x05c4 || cp === 0x05c5 || cp === 0x05c7;
const SHEKEL = 0x20aa;
const isDigit = (cp: number) => cp >= 0x30 && cp <= 0x39;
const isLatin = (cp: number) => (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f);
const NUM_SEP = new Set([0x2e, 0x2c, 0x3a, 0x2f, 0x2d]); // . , : / -
const MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«" };

/** Is this character drawn with the Hebrew font (vs the Latin/standard one)? */
export function isHebrewChar(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return isHebrew(cp);
}

function classify(chars: string[]): Dir[] {
  const cps = chars.map((c) => c.codePointAt(0)!);
  const dir: Dir[] = cps.map((cp) => (isHebrew(cp) ? "R" : isDigit(cp) || isLatin(cp) ? "L" : "N"));
  // Number-internal separators and a leading sign directly attached to a number are LTR.
  for (let i = 0; i < cps.length; i++) {
    if (dir[i] !== "N" || !NUM_SEP.has(cps[i]!)) continue;
    const prevDigit = i > 0 && isDigit(cps[i - 1]!);
    const nextDigit = i + 1 < cps.length && isDigit(cps[i + 1]!);
    if (prevDigit && nextDigit) dir[i] = "L";
    else if (cps[i] === 0x2d && nextDigit && (i === 0 || dir[i - 1] === "N")) dir[i] = "L";
  }
  // Resolve neutrals: between two L -> L, otherwise the RTL base.
  const out: Dir[] = [...dir];
  let i = 0;
  while (i < out.length) {
    if (out[i] !== "N") {
      i++;
      continue;
    }
    let j = i;
    while (j < out.length && out[j] === "N") j++;
    const before = i > 0 ? out[i - 1] : "R";
    const after = j < out.length ? out[j] : "R";
    // As in UAX #9 (W7/N1): digits only take the LTR context of a preceding Latin letter. After Hebrew they count as RTL for the
    // neutrals around them, so "23.06.2026 · 2" in a Hebrew line keeps the two numbers in RTL order.
    let strong: Dir = "R";
    for (let k = i - 1; k >= 0; k--) {
      if (isHebrew(cps[k]!)) break;
      if (isLatin(cps[k]!)) {
        strong = "L";
        break;
      }
    }
    const resolved: Dir = before === "L" && after === "L" && strong === "L" ? "L" : "R";
    for (let k = i; k < j; k++) out[k] = resolved;
    i = j;
  }
  return out;
}

/** Reorders one logical line (no newlines) of an RTL paragraph into visual left-to-right order. */
export function visualRtl(line: string): string {
  const chars = [...line];
  if (chars.length === 0) return "";
  const dir = classify(chars);
  const runs: { dir: Dir; chars: string[] }[] = [];
  chars.forEach((ch, idx) => {
    const d = dir[idx]!;
    const last = runs[runs.length - 1];
    if (last && last.dir === d) last.chars.push(ch);
    else runs.push({ dir: d, chars: [ch] });
  });
  const rendered = runs.map((run) => {
    if (run.dir === "L") return run.chars.join("");
    // RTL run: reverse by cluster (base letter + following marks), mirror brackets.
    const clusters: string[] = [];
    for (const ch of run.chars) {
      if (isMark(ch.codePointAt(0)!) && clusters.length) clusters[clusters.length - 1] += ch;
      else clusters.push(MIRROR[ch] ?? ch);
    }
    return clusters.reverse().join("");
  });
  return rendered.reverse().join("");
}

/** Splits already-ordered text into maximal Hebrew / non-Hebrew segments (to pick the font per segment). */
export function splitScripts(visual: string): { text: string; hebrew: boolean }[] {
  const out: { text: string; hebrew: boolean }[] = [];
  for (const ch of visual) {
    const cp = ch.codePointAt(0)!;
    // Marks always belong to the Hebrew font; neutrals attach to the preceding segment when it is Latin-safe.
    const he = isHebrew(cp) || cp === SHEKEL; // the standard Latin font has no ₪
    const last = out[out.length - 1];
    if (last && last.hebrew === he) last.text += ch;
    else out.push({ text: ch, hebrew: he });
  }
  return out;
}
