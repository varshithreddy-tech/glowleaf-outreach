// Input layer, part 1: turn an uploaded .xlsx into plain text rows. Every cell becomes text;
// formulas are kept as their literal text and never executed.
import ExcelJS from "exceljs";

export interface Sheet {
  name: string;
  rows: string[][];
}

export type ParseResult = { ok: true; sheets: Sheet[] } | { ok: false; error: string };

export function normaliseName(s: string): string {
  return String(s ?? "").trim().toLowerCase().replace(/\s+/g, "_");
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function cellToText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return "";
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.formula === "string") return ("=" + o.formula).trim();
    if (typeof o.sharedFormula === "string") return ("=" + o.sharedFormula).trim();
    if (Array.isArray(o.richText)) return o.richText.map((r: { text?: string }) => r?.text ?? "").join("").trim();
    if (typeof o.text === "string") return o.text.trim();
    if ("error" in o) return String(o.error ?? "");
    if ("result" in o) return cellToText(o.result);
  }
  return String(v).trim();
}

export async function parseRoster(buf: Buffer | Uint8Array): Promise<ParseResult> {
  const bytes = Buffer.from(buf);
  if (bytes.length === 0) return { ok: false, error: "The uploaded file is empty. Please upload a .xlsx Excel file." };
  // .xlsx files are zip archives: they start with "PK\x03\x04".
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    return { ok: false, error: "The uploaded file is not a valid Excel file (.xlsx). CSV, PDF and old .xls files are not accepted." };
  }
  const wb = new ExcelJS.Workbook();
  try {
    // exceljs types expect a Node Buffer; cast keeps both runtimes happy.
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    return { ok: false, error: "The uploaded file is not a valid Excel file (.xlsx): it could not be read (corrupt or wrong format)." };
  }
  const sheets: Sheet[] = [];
  wb.eachSheet((ws) => {
    const rows: string[][] = [];
    const width = Math.min(ws.actualColumnCount || ws.columnCount || 0, 200);
    ws.eachRow({ includeEmpty: false }, (row) => {
      const out: string[] = [];
      for (let c = 1; c <= Math.max(width, row.cellCount); c++) {
        out.push(cellToText(row.getCell(c).value));
      }
      if (out.some((x) => x !== "")) rows.push(out);
    });
    sheets.push({ name: ws.name, rows });
  });
  return { ok: true, sheets };
}
