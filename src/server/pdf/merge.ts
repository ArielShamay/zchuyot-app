import fs from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { splitScripts, visualRtl } from "./bidi";

/**
 * Merge uploads into ONE pdf (the monthly "submission basket").
 *
 * - application/pdf: pages copied as-is. Encrypted/corrupt PDFs are skipped and reported.
 * - image/jpeg, image/png: embedded on an A4 page (portrait or landscape by aspect), scaled to fit with margins.
 * - image/webp, image/heic: pdf-lib cannot embed them and we add no codec dependency -> SKIPPED and reported in
 *   `skipped` so the UI can say "convert and re-upload". (The client normally downscales/converts camera photos to JPEG.)
 *
 * COVER PAGE: Hebrew, right-to-left. Noto Sans Hebrew (SIL OFL 1.1, src/server/pdf/fonts, license file alongside) is
 * embedded through @pdf-lib/fontkit for Hebrew letters; digits / Latin / punctuation use Helvetica (the Hebrew font
 * subset has no Latin glyphs). Lines are reordered visually with ./bidi (numbers and dates stay LTR) and right-aligned.
 */

export type MergeInput = { bytes: Uint8Array; mime: string; name?: string };

export type CoverItem = {
  /** ISO yyyy-mm-dd of the receipt (rendered dd.MM.yyyy). */
  date?: string | null;
  receiptNumber?: string | null;
  amountAgorot?: number | null;
  /** Optional free note (a column appears only when at least one item has one). */
  label?: string | null;
};

export type MergeOptions = {
  /** Items align by index with `files`. Omit to skip the cover page. */
  cover?: { title?: string; subtitle?: string; items: CoverItem[] };
};

export type SkipReason = "unsupported_image" | "unreadable_pdf" | "unreadable_image" | "unsupported_type";

export type MergeResult = {
  bytes: Uint8Array;
  /** Total pages including cover. */
  pageCount: number;
  /** Per input index: first page number (1-based, after the cover) of that file; missing for skipped files. */
  startPages: (number | undefined)[];
  skipped: { index: number; name?: string; reason: SkipReason }[];
};

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 28;
const RIGHT = A4.w - MARGIN - 12;
const LEFT = MARGIN + 12;

export function formatAgorot(a: number): string {
  const sign = a < 0 ? "-" : "";
  const abs = Math.abs(a);
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${whole}.${String(abs % 100).padStart(2, "0")}`;
}

const ROWS_PER_COVER_PAGE = 34;

function coverPageCount(items: number): number {
  return Math.max(1, Math.ceil(items / ROWS_PER_COVER_PAGE));
}

const fontDir = () => path.join(/*turbopackIgnore: true*/ process.cwd(), "src", "server", "pdf", "fonts");
const fontBytes = new Map<string, Uint8Array>();
function loadFont(file: string): Uint8Array {
  let b = fontBytes.get(file);
  if (!b) {
    b = new Uint8Array(fs.readFileSync(path.join(fontDir(), file)));
    fontBytes.set(file, b);
  }
  return b;
}

type CoverFonts = { he: PDFFont; heBold: PDFFont; lat: PDFFont; latBold: PDFFont };

async function embedCoverFonts(doc: PDFDocument): Promise<CoverFonts> {
  doc.registerFontkit(fontkit);
  return {
    he: await doc.embedFont(loadFont("NotoSansHebrew-Regular.ttf"), { subset: true }),
    heBold: await doc.embedFont(loadFont("NotoSansHebrew-Bold.ttf"), { subset: true }),
    lat: await doc.embedFont(StandardFonts.Helvetica),
    latBold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
}

/** Drops characters the target font cannot encode (never renders garbage / never throws). */
function sanitize(text: string, font: PDFFont): string {
  const set = new Set(font.getCharacterSet());
  return [...text].filter((ch) => set.has(ch.codePointAt(0)!)).join("");
}

const HEBREW_LETTER = /[֐-׿יִ-ﭏ]/;

type Segment = { text: string; font: PDFFont };

/** Visual (left-to-right) segments for one logical RTL line, each with the right font. */
function layoutLine(text: string, f: CoverFonts, bold: boolean, max: number): Segment[] {
  const clipped = [...text.replace(/\s+/g, " ").trim()].slice(0, max).join("");
  const he = bold ? f.heBold : f.he;
  const lat = bold ? f.latBold : f.lat;
  return splitScripts(visualRtl(clipped))
    .map((s) => {
      const font = s.hebrew ? he : lat;
      const text = sanitize(s.text, font);
      // fontkit lays out a run containing Hebrew letters as RTL and reverses its glyphs itself. `text` is already in visual
      // order, so feed it reversed to end up with the visual order on the page (otherwise every word comes out mirrored).
      return { text: HEBREW_LETTER.test(text) ? [...text].reverse().join("") : text, font };
    })
    .filter((s) => s.text.length > 0);
}

const widthOf = (segs: Segment[], size: number) => segs.reduce((w, s) => w + s.font.widthOfTextAtSize(s.text, size), 0);

/** Draws a logical line so that its right edge sits at `rightX` (RTL alignment). */
function drawRtl(page: PDFPage, text: string, rightX: number, y: number, size: number, f: CoverFonts, opts: { bold?: boolean; color?: ReturnType<typeof rgb>; max?: number } = {}) {
  const segs = layoutLine(text, f, !!opts.bold, opts.max ?? 60);
  let x = rightX - widthOf(segs, size);
  for (const s of segs) {
    page.drawText(s.text, { x, y, size, font: s.font, color: opts.color });
    x += s.font.widthOfTextAtSize(s.text, size);
  }
}

/** Draws a line with its left edge at `leftX` (used for the page counter). */
function drawLtrAt(page: PDFPage, text: string, leftX: number, y: number, size: number, f: CoverFonts, color?: ReturnType<typeof rgb>) {
  const segs = layoutLine(text, f, false, 60);
  let x = leftX;
  for (const s of segs) {
    page.drawText(s.text, { x, y, size, font: s.font, color });
    x += s.font.widthOfTextAtSize(s.text, size);
  }
}

const dmy = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
};

function drawCover(
  doc: PDFDocument,
  f: CoverFonts,
  cover: NonNullable<MergeOptions["cover"]>,
  rows: { item: CoverItem; n: number; page?: number }[],
) {
  const total = rows.reduce((s, r) => s + (r.item.amountAgorot ?? 0), 0);
  const pages = coverPageCount(rows.length);
  const hasLabel = rows.some((r) => r.item.label);
  const grey = rgb(0.4, 0.4, 0.4);
  // Right edges of the columns, RTL: number, date, receipt number, amount, page, (note).
  const col = { n: RIGHT, date: RIGHT - 30, no: RIGHT - 125, amt: RIGHT - 235, pg: RIGHT - 320, note: RIGHT - 370 };
  for (let p = 0; p < pages; p++) {
    const page = doc.insertPage(p, [A4.w, A4.h]);
    let y = A4.h - 60;
    drawRtl(page, cover.title || "סל הגשה", RIGHT, y, 20, f, { bold: true, max: 70 });
    y -= 22;
    if (cover.subtitle) drawRtl(page, cover.subtitle, RIGHT, y, 12, f);
    drawLtrAt(page, `${p + 1} / ${pages}`, LEFT, y, 10, f, grey);
    y -= 34;
    const head = (t: string, x: number) => drawRtl(page, t, x, y, 10, f, { bold: true });
    head("#", col.n);
    head("תאריך", col.date);
    head("מספר קבלה", col.no);
    head("סכום (₪)", col.amt);
    head("עמוד", col.pg);
    if (hasLabel) head("הערה", col.note);
    y -= 6;
    page.drawLine({ start: { x: LEFT, y }, end: { x: RIGHT, y }, thickness: 0.6, color: rgb(0.5, 0.5, 0.5) });
    y -= 16;
    for (const r of rows.slice(p * ROWS_PER_COVER_PAGE, (p + 1) * ROWS_PER_COVER_PAGE)) {
      const t = (s: string, x: number, max = 24) => drawRtl(page, s, x, y, 10, f, { max });
      t(String(r.n), col.n);
      t(dmy(r.item.date) || "-", col.date, 10);
      t(r.item.receiptNumber || "-", col.no, 16);
      t(r.item.amountAgorot == null ? "-" : formatAgorot(r.item.amountAgorot), col.amt, 14);
      t(r.page ? String(r.page) : "-", col.pg, 6);
      if (hasLabel) t(r.item.label ?? "", col.note, 22);
      y -= 18;
    }
    if (p === pages - 1) {
      y -= 8;
      page.drawLine({ start: { x: LEFT, y: y + 12 }, end: { x: RIGHT, y: y + 12 }, thickness: 0.6, color: rgb(0.5, 0.5, 0.5) });
      drawRtl(page, `סה״כ קבלות: ${rows.length}`, RIGHT, y - 4, 11, f, { bold: true });
      drawRtl(page, `סה״כ לתשלום: ${formatAgorot(total)} ₪`, col.amt + 10, y - 4, 11, f, { bold: true });
    }
  }
}

function addImagePage(doc: PDFDocument, img: { width: number; height: number }, draw: (page: PDFPage, x: number, y: number, w: number, h: number) => void) {
  const landscape = img.width > img.height * 1.15;
  const pw = landscape ? A4.h : A4.w;
  const ph = landscape ? A4.w : A4.h;
  const page = doc.addPage([pw, ph]);
  const scale = Math.min((pw - 2 * MARGIN) / img.width, (ph - 2 * MARGIN) / img.height, 1.5);
  const w = img.width * scale;
  const h = img.height * scale;
  draw(page, (pw - w) / 2, (ph - h) / 2, w, h);
}

export async function mergeToPdf(files: MergeInput[], opts: MergeOptions = {}): Promise<MergeResult> {
  const doc = await PDFDocument.create();
  const skipped: MergeResult["skipped"] = [];
  const startPagesRaw: (number | undefined)[] = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    const skip = (reason: SkipReason) => {
      skipped.push({ index: i, name: f.name, reason });
      startPagesRaw.push(undefined);
    };
    try {
      if (f.mime === "application/pdf") {
        let src: PDFDocument;
        try {
          src = await PDFDocument.load(f.bytes, { ignoreEncryption: false });
        } catch {
          skip("unreadable_pdf");
          continue;
        }
        const copied = await doc.copyPages(src, src.getPageIndices());
        startPagesRaw.push(doc.getPageCount() + 1);
        copied.forEach((p) => doc.addPage(p));
      } else if (f.mime === "image/jpeg" || f.mime === "image/png") {
        const img = f.mime === "image/jpeg" ? await doc.embedJpg(f.bytes) : await doc.embedPng(f.bytes);
        startPagesRaw.push(doc.getPageCount() + 1);
        addImagePage(doc, img, (page, x, y, w, h) => page.drawImage(img, { x, y, width: w, height: h }));
      } else if (f.mime === "image/webp" || f.mime === "image/heic") {
        skip("unsupported_image");
      } else {
        skip("unsupported_type");
      }
    } catch {
      skip(f.mime === "application/pdf" ? "unreadable_pdf" : "unreadable_image");
    }
  }

  let startPages = startPagesRaw;
  if (opts.cover) {
    const fonts = await embedCoverFonts(doc);
    const offset = coverPageCount(files.length || 0);
    startPages = startPagesRaw.map((p) => (p === undefined ? undefined : p + offset));
    const rows = files.map((_, i) => ({ item: opts.cover!.items[i] ?? {}, n: i + 1, page: startPages[i] }));
    drawCover(doc, fonts, opts.cover, rows);
  }

  const bytes = await doc.save();
  return { bytes, pageCount: doc.getPageCount(), startPages, skipped };
}
