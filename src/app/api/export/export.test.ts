import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { HouseholdExport } from "@/server/dal/export";
import { buildWorkbook, cellValue, headerLabel } from "./workbook";
import { createZip, crc32, safeZipName } from "./zip";

function readZip(buf: Buffer): Record<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: Record<string, Buffer> = {};
  for (let i = 0; i < count; i += 1) {
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    const lnlen = buf.readUInt16LE(off + 26);
    const lxlen = buf.readUInt16LE(off + 28);
    const start = off + 30 + lnlen + lxlen;
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    expect(crc32(data)).toBe(crc);
    out[name] = Buffer.from(data);
    p += 46 + nlen;
  }
  return out;
}

describe("zip", () => {
  it("round-trips stored and deflated entries with Hebrew names", () => {
    const big = Buffer.from("שלום ".repeat(500), "utf8");
    const zip = createZip([
      { name: "a.txt", data: Buffer.from("hi") },
      { name: "documents/קבלה.txt", data: big },
    ]);
    const files = readZip(zip);
    expect(files["a.txt"].toString()).toBe("hi");
    expect(files["documents/קבלה.txt"].equals(big)).toBe(true);
  });
  it("neutralises path traversal", () => {
    expect(safeZipName("../../etc/passwd")).toBe("etc/passwd");
    expect(safeZipName("..")).toBe("file");
    expect(safeZipName("a\\b:c.txt")).toBe("a/b_c.txt");
  });
  it("matches the known CRC-32 of '123456789'", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
});

describe("workbook", () => {
  it("converts agorot to shekels and flattens values", () => {
    expect(cellValue("amountPaidAgorot", 12345)).toBe(123.45);
    expect(headerLabel("amountPaidAgorot")).toBe("amountPaid (₪)");
    expect(cellValue("tags", ["a", "b"])).toBe("a, b");
    expect(cellValue("when", new Date("2026-01-02T03:04:05Z"))).toBe("2026-01-02 03:04:05");
    expect(cellValue("x", null)).toBeNull();
  });
  it("writes an RTL sheet per table", async () => {
    const data = {
      exportedAt: "2026-11-18T10:00:00.000Z",
      tables: { expenses: [{ id: "1", amountPaidAgorot: 50000, serviceDate: "2026-10-01" }] },
      documents: [],
    } as unknown as HouseholdExport;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildWorkbook(data)) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("הוצאות וקבלות");
    expect(ws).toBeTruthy();
    expect(ws!.getRow(2).getCell(2).value).toBe(500);
    expect(wb.worksheets.length).toBe(19);
  });
});
