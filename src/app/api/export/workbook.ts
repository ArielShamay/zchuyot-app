import ExcelJS from "exceljs";
import { APP_NAME } from "@/config/app";
import type { ExportRow, ExportTableName, HouseholdExport } from "@/server/dal/export";

/** Hebrew sheet names (Excel limits: 31 chars, no []:*?/\ ). */
export const SHEET_TITLES: Record<ExportTableName, string> = {
  eligibilityProfiles: "פרופיל זכאות",
  familyMembers: "בני משפחה",
  providers: "ספקים",
  approvals: "אישורים",
  expenses: "הוצאות וקבלות",
  documents: "מסמכים",
  claims: "בקשות",
  claimExpenses: "הוצאות בבקשות",
  claimStatusEvents: "היסטוריית סטטוס",
  payslips: "תלושים",
  payslipLines: "שורות תלוש",
  payments: "תשלומים",
  paymentAllocations: "שיוך תשלומים",
  inquiries: "בירורים",
  tasks: "משימות",
  taskEvents: "היסטוריית משימות",
  householdEntitlements: "זכויות שלי",
  auditLog: "יומן שינויים",
  notifications: "התראות",
};

/** Cell value: money in agorot becomes shekels, dates ISO strings, arrays/objects readable text. */
export function cellValue(key: string, value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (key.endsWith("Agorot") && typeof value === "number") return value / 100;
  if (value instanceof Date) return value.toISOString().slice(0, 19).replace("T", " ");
  if (Array.isArray(value)) return value.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return String(value);
}

export function headerLabel(key: string): string {
  return key.endsWith("Agorot") ? `${key.slice(0, -6)} (₪)` : key;
}

function addSheet(wb: ExcelJS.Workbook, title: string, rows: ExportRow[]) {
  const ws = wb.addWorksheet(title.slice(0, 31), { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  const keys = rows.length > 0 ? Object.keys(rows[0]) : [];
  ws.columns = keys.map((k) => ({ header: headerLabel(k), key: k, width: Math.min(40, Math.max(12, k.length + 4)) }));
  for (const r of rows) ws.addRow(Object.fromEntries(keys.map((k) => [k, cellValue(k, r[k])])));
  ws.getRow(1).font = { bold: true };
}

export async function buildWorkbook(data: HouseholdExport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = APP_NAME;
  wb.created = new Date(data.exportedAt);
  const info = wb.addWorksheet("מידע", { views: [{ rightToLeft: true }] });
  info.addRow([`ייצוא נתונים מ״${APP_NAME}״`]);
  info.addRow(["תאריך הייצוא", data.exportedAt.slice(0, 10)]);
  info.addRow(["סכומים מוצגים בשקלים. מסמכים (תמונות וקבצי PDF) נמצאים בתיקיית documents בקובץ ה־ZIP."]);
  info.getRow(1).font = { bold: true, size: 14 };
  info.getColumn(1).width = 28;
  for (const name of Object.keys(SHEET_TITLES) as ExportTableName[]) addSheet(wb, SHEET_TITLES[name], data.tables[name] ?? []);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
