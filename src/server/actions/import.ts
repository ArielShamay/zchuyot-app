"use server";

import ExcelJS from "exceljs";
import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { isIsoDate } from "@/lib/engines";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";
import { runImport, type ImportSummary } from "./import-core";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_COLS = 60;

export type ParsedSheet = { name: string; headerRowNumber: number; headers: string[]; rows: (string | number | null)[][]; truncated: boolean };

/** exceljs cell value -> plain string / number / ISO date. */
function plainCell(v: ExcelJS.CellValue): string | number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number" || typeof v === "string") return typeof v === "string" ? v.trim() || null : v;
  if (typeof v === "boolean") return v ? "כן" : "לא";
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if ("result" in o) return plainCell(o.result as ExcelJS.CellValue);
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("").trim() || null;
    if (typeof o.text === "string") return o.text.trim() || null;
    if ("error" in o) return null;
  }
  return null;
}

/** Header row = the first row with at least two filled cells among the first 15 rows. */
function splitHeader(all: (string | number | null)[][]): { headerIdx: number; headers: string[]; rows: (string | number | null)[][] } {
  let idx = all.slice(0, 15).findIndex((r) => r.filter((c) => c !== null && String(c).trim() !== "").length >= 2);
  if (idx < 0) idx = 0;
  const width = Math.min(MAX_COLS, Math.max(0, ...all.map((r) => r.length)));
  const headers = Array.from({ length: width }, (_, i) => {
    const h = all[idx]?.[i];
    return h === null || h === undefined || String(h).trim() === "" ? `עמודה ${i + 1}` : String(h).trim();
  });
  const rows = all.slice(idx + 1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null));
  return { headerIdx: idx, headers, rows };
}

function decodeCsv(buf: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1255").decode(buf);
  }
}

/** Reads an uploaded .xlsx / .csv in memory (nothing is stored) and returns its sheets for the wizard. */
export async function parseImportFileAction(formData: FormData): Promise<ActionResult<{ sheets: ParsedSheet[] }>> {
  await requireSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("לא נבחר קובץ. אפשר לנסות שוב.");
  if (file.size > MAX_BYTES) return fail("הקובץ גדול מדי (עד 5MB). אפשר לייבא אותו בכמה חלקים.");
  const name = file.name.toLowerCase();
  const buf = Buffer.from(await file.arrayBuffer());
  const sheets: ParsedSheet[] = [];
  try {
    if (name.endsWith(".xlsx")) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      for (const ws of wb.worksheets) {
        if (ws.state === "hidden" || ws.state === "veryHidden") continue;
        const all: (string | number | null)[][] = [];
        ws.eachRow({ includeEmpty: true }, (row, n) => {
          if (n > MAX_ROWS + 20) return;
          const cells: (string | number | null)[] = [];
          for (let c = 1; c <= Math.min(MAX_COLS, ws.columnCount); c += 1) cells.push(plainCell(row.getCell(c).value));
          all[n - 1] = cells;
        });
        const dense = Array.from(all, (r) => r ?? []);
        const { headerIdx, headers, rows } = splitHeader(dense);
        if (rows.length === 0) continue;
        sheets.push({ name: ws.name, headerRowNumber: headerIdx + 1, headers, rows: rows.slice(0, MAX_ROWS), truncated: rows.length > MAX_ROWS });
      }
    } else if (name.endsWith(".csv")) {
      const parsed = Papa.parse<string[]>(decodeCsv(buf), { skipEmptyLines: "greedy" });
      const all = parsed.data.map((r) => r.map((c) => (c.trim() === "" ? null : c.trim())));
      const { headerIdx, headers, rows } = splitHeader(all);
      if (rows.length > 0) sheets.push({ name: "CSV", headerRowNumber: headerIdx + 1, headers, rows: rows.slice(0, MAX_ROWS), truncated: rows.length > MAX_ROWS });
    } else {
      return fail("אפשר לייבא קובץ אקסל (xlsx) או CSV בלבד. אם הקובץ בפורמט xls ישן, אפשר לשמור אותו מחדש כ־xlsx.");
    }
  } catch {
    return fail("לא הצלחנו לקרוא את הקובץ. כדאי לבדוק שהוא נפתח באקסל, ולנסות שוב.");
  }
  if (sheets.length === 0) return fail("לא מצאנו בקובץ שורות עם נתונים.");
  return ok({ sheets });
}

const rowSchema = z.object({
  rowNumber: z.number().int().min(1).max(100_000),
  date: z.string().refine(isIsoDate, "אחד התאריכים לא תקין."),
  provider: z.string().max(120),
  beneficiary: z.string().max(80),
  description: z.string().max(300),
  requestedAgorot: z.number().int().min(1).max(10_000_000_000),
  payments: z
    .array(z.object({ amountAgorot: z.number().int().min(1).max(10_000_000_000), month: z.string().regex(/^\d{4}-\d{2}-01$/).nullable() }))
    .max(24),
  status: z.enum(["not_submitted", "submitted", "in_review", "needs_completion", "rejected", "paid"]),
  notes: z.string().max(500),
});
const importSchema = z.object({
  rows: z.array(rowSchema).min(1, "אין שורות לייבוא.").max(MAX_ROWS),
  entitlementId: z.uuid("צריך לבחור סוג הוצאה."),
  defaultBeneficiaryId: z.uuid().nullable(),
});

/** Imports the (user-reviewed) rows. Owners and editing helpers only (enforced by the DAL). */
export async function commitImportAction(input: z.input<typeof importSchema>): Promise<ActionResult<ImportSummary>> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "חלק מהנתונים לא תקינים. אפשר לחזור לתצוגה המקדימה ולבדוק.");
  const { tenant, user } = await requireSession();
  return runAction(async () => {
    const summary = await runImport(tenant, parsed.data.rows, {
      entitlementId: parsed.data.entitlementId,
      defaultBeneficiaryId: parsed.data.defaultBeneficiaryId,
      selfName: user.name,
    });
    for (const p of ["/", "/receipts", "/claims", "/money", "/providers", "/family", "/tasks"]) revalidatePath(p);
    return ok(summary);
  });
}
