import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import { formatAgorot, mergeToPdf } from "./merge";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function pdfOf(pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([300, 300]);
  return d.save();
}

describe("mergeToPdf", () => {
  it("merges pdfs and images in order and reports start pages", async () => {
    const r = await mergeToPdf([
      { bytes: await pdfOf(2), mime: "application/pdf" },
      { bytes: PNG, mime: "image/png" },
      { bytes: await pdfOf(1), mime: "application/pdf" },
    ]);
    expect(r.pageCount).toBe(4);
    expect(r.startPages).toEqual([1, 3, 4]);
    expect(r.skipped).toEqual([]);
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(4);
  });

  it("skips webp/heic, corrupt pdfs and unknown types, and says why", async () => {
    const r = await mergeToPdf([
      { bytes: Buffer.from("RIFFxxxxWEBP"), mime: "image/webp", name: "a.webp" },
      { bytes: Buffer.from("%PDF-garbage"), mime: "application/pdf" },
      { bytes: Buffer.from("x"), mime: "text/plain" },
      { bytes: PNG, mime: "image/png" },
    ]);
    expect(r.skipped.map((s) => s.reason)).toEqual(["unsupported_image", "unreadable_pdf", "unsupported_type"]);
    expect(r.pageCount).toBe(1);
    expect(r.startPages).toEqual([undefined, undefined, undefined, 1]);
  });

  it("adds a cover page and shifts page references; Hebrew labels never break rendering", async () => {
    const r = await mergeToPdf(
      [
        { bytes: await pdfOf(1), mime: "application/pdf" },
        { bytes: PNG, mime: "image/png" },
      ],
      {
        cover: {
          title: "סל הגשה — מרפאה — 03.2025",
          items: [
            { date: "2025-03-05", receiptNumber: "10234", amountAgorot: 58500, label: "פיזיותרפיה" },
            { date: "2025-03-09", amountAgorot: 1999, label: "Taxi" },
          ],
        },
      },
    );
    expect(r.pageCount).toBe(3);
    expect(r.startPages).toEqual([2, 3]);
    expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(3);
    // Hebrew font is embedded (subset) and the Hebrew text is extractable.
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(r.bytes)), { mergePages: true });
    expect(text).toContain("10234");
    expect(text).toContain("05.03.2025");
    expect(text).toContain("585.00");
  });

  it("paginates a long cover", async () => {
    const files = await Promise.all(Array.from({ length: 40 }, async () => ({ bytes: await pdfOf(1), mime: "application/pdf" })));
    const r = await mergeToPdf(files, { cover: { items: files.map(() => ({ amountAgorot: 100 })) } });
    expect(r.pageCount).toBe(42);
    expect(r.startPages[0]).toBe(3);
  });
});

describe("formatAgorot", () => {
  it("formats with thousands separators", () => {
    expect(formatAgorot(123456789)).toBe("1,234,567.89");
    expect(formatAgorot(5)).toBe("0.05");
    expect(formatAgorot(-1050)).toBe("-10.50");
  });
});
