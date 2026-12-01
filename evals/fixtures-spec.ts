// Fixture definitions: valid.xlsx (C001–C005 as in glowleaf-evals.md) and one broken copy per D1 row.
// Used by evals/make-fixtures.ts (writes files) and by the vitest unit tests (in memory).
import ExcelJS from "exceljs";

export type Cell = string | number | { formula: string };
export interface SheetSpec { name: string; rows: Cell[][] }
export interface FixtureSpec { file: string; why: string; sheets?: SheetSpec[]; raw?: Buffer }

export const MANAGER = (process.env.GMAIL_ADDRESS || "").trim() || "glowleaf.manager@example.com";

export const CREATOR_HEADER = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const INVITE_HEADER = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export const CREATORS: Cell[][] = [
  ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
  ["C002", "Arjun Mehta", "arjun.mehta@example.com", "Grooming", 8000, 10000],
  ["C003", "Meera Iyer", "meera.iyer@example.com", "Beauty", 15000, 15000],
  ["C004", "Kabir Shah", "kabir.shah@example.com", "Lifestyle", 12000, 18000],
  ["C005", "Sana Khan", "sana.khan@example.com", "Skincare", 5000, 7000],
];

export const CAMPAIGN = "Glow Serum Launch";
export const DELIVERABLES = "1 Reel and 2 Stories";
export const DEADLINE = "2026-12-15";

export function invites(manager = MANAGER): Cell[][] {
  return [
    ["INV-001", "C001", CAMPAIGN, DELIVERABLES, DEADLINE, manager],
    ["INV-002", "C002", CAMPAIGN, DELIVERABLES, DEADLINE, manager],
    ["INV-003", "C003", CAMPAIGN, DELIVERABLES, DEADLINE, manager],
    ["INV-004", "C004", CAMPAIGN, DELIVERABLES, DEADLINE, manager],
    ["INV-005", "C005", CAMPAIGN, DELIVERABLES, DEADLINE, manager],
    ["INV-006", "C005", "Sunscreen Summer Drop", "1 Reel", DEADLINE, manager],
  ];
}

const clone = (rows: Cell[][]) => rows.map((r) => [...r]);
const std = (cr = CREATORS, inv = invites()): SheetSpec[] => [
  { name: "Creators", rows: [CREATOR_HEADER, ...clone(cr)] },
  { name: "Invitations", rows: [INVITE_HEADER, ...clone(inv)] },
];
function edit(fn: (c: Cell[][], i: Cell[][]) => void): SheetSpec[] {
  const c = clone(CREATORS);
  const i = invites();
  fn(c, i);
  return std(c, i);
}

export function fixtureSpecs(): FixtureSpec[] {
  const many: Cell[][] = [];
  const manyC: Cell[][] = [];
  for (let n = 1; n <= 200; n++) {
    const id = `C${String(n).padStart(3, "0")}`;
    manyC.push([id, `Creator ${n}`, `creator${n}@example.com`, "Skincare", 10000, 14000]);
    many.push([`INV-${String(n).padStart(3, "0")}`, id, CAMPAIGN, DELIVERABLES, DEADLINE, MANAGER]);
  }
  return [
    { file: "valid.xlsx", why: "1.1 baseline", sheets: std() },
    { file: "d1_02_no_invitations_sheet.xlsx", why: "1.2", sheets: [std()[0]] },
    { file: "d1_03_no_creators_sheet.xlsx", why: "1.3", sheets: [std()[1]] },
    { file: "d1_04_unknown_creator.xlsx", why: "1.4 INV-003 → C999", sheets: edit((_c, i) => { i[2][1] = "C999"; }) },
    { file: "d1_05_blank_email.xlsx", why: "1.5 C002 email blank", sheets: edit((c) => { c[1][2] = ""; }) },
    { file: "d1_06_blank_manager.xlsx", why: "1.6 INV-002 manager blank", sheets: edit((_c, i) => { i[1][5] = ""; }) },
    { file: "d1_07_two_problems.xlsx", why: "1.7 = 1.4 + 1.5", sheets: edit((c, i) => { i[2][1] = "C999"; c[1][2] = ""; }) },
    {
      file: "d1_08_sheet_names_case_space.xlsx", why: "1.8",
      sheets: [{ name: "creators", rows: std()[0].rows }, { name: "Invitations ", rows: std()[1].rows }],
    },
    {
      file: "d1_09_missing_max_fee_column.xlsx", why: "1.9",
      sheets: [{ name: "Creators", rows: [CREATOR_HEADER.slice(0, 5), ...CREATORS.map((r) => r.slice(0, 5))] }, std()[1]],
    },
    { file: "d1_10a_fee_words.xlsx", why: "1.10 'ten thousand'", sheets: edit((c) => { c[0][4] = "ten thousand"; }) },
    { file: "d1_10b_fee_blank.xlsx", why: "1.10 blank", sheets: edit((c) => { c[0][4] = ""; }) },
    { file: "d1_11_std_above_max.xlsx", why: "1.11", sheets: edit((c) => { c[0][4] = 15000; c[0][5] = 12000; }) },
    { file: "d1_12_duplicate_invite.xlsx", why: "1.12", sheets: edit((_c, i) => { i[1][0] = "INV-001"; }) },
    { file: "d1_13_duplicate_creator.xlsx", why: "1.13", sheets: edit((c) => { c.push(["C001", "Riya K", "riya.other@example.com", "Skincare", 10000, 14000]); }) },
    { file: "d1_14_invalid_email.xlsx", why: "1.14", sheets: edit((c) => { c[0][2] = "riya@"; }) },
    { file: "d1_15_headers_only.xlsx", why: "1.15", sheets: [{ name: "Creators", rows: [CREATOR_HEADER] }, { name: "Invitations", rows: [INVITE_HEADER] }] },
    { file: "d1_16a_pdf_renamed.xlsx", why: "1.16", raw: Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n") },
    { file: "d1_16b_csv.xlsx", why: "1.16", raw: Buffer.from("creator_id,name,email\nC001,Riya,riya@example.com\n") },
    { file: "d1_16c_empty.xlsx", why: "1.16", raw: Buffer.alloc(0) },
    { file: "d1_16d_corrupt_zip.xlsx", why: "1.16", raw: Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]) },
    { file: "d1_17_ids_with_spaces.xlsx", why: "1.17", sheets: edit((c, i) => { c[0][0] = "C001 "; i[0][1] = " C001"; i[0][0] = "INV-001 "; }) },
    { file: "d1_18_fees_as_text.xlsx", why: "1.18", sheets: edit((c) => { c[0][4] = "₹10,000"; c[0][5] = "₹14,000"; }) },
    {
      file: "d1_19_extra_columns_sheet.xlsx", why: "1.19",
      sheets: [
        { name: "Creators", rows: [[...CREATOR_HEADER, "instagram"], ...CREATORS.map((r) => [...r, "@handle"])] },
        { name: "Invitations", rows: [[...INVITE_HEADER, "notes"], ...invites().map((r) => [...r, "n/a"])] },
        { name: "Notes", rows: [["anything"], ["ignored"]] },
      ],
    },
    { file: "d1_20_creator_without_invite.xlsx", why: "1.20", sheets: edit((c) => { c.push(["C006", "Dev Rao", "dev.rao@example.com", "Fitness", 9000, 11000]); }) },
    { file: "d1_21_past_deadline.xlsx", why: "1.21", sheets: edit((_c, i) => { i[0][4] = "2025-01-10"; }) },
    { file: "d1_22_200_invites.xlsx", why: "1.22", sheets: std(manyC, many) },
    { file: "d2_06_reupload.xlsx", why: "2.6 same file uploaded twice (own copy so other cases never share its hash)", sheets: edit((_c, i) => { for (const r of i) r[2] = "Re-upload Check"; }) },
    { file: "d10_04_smtp_fail.xlsx", why: "10.4 C003 address triggers a simulated SMTP failure in test mode", sheets: edit((c) => { c[2][2] = "meera.iyer+smtpfail@example.com"; }) },
    { file: "d4_05_exclusivity_in_brief.xlsx", why: "4.5", sheets: edit((_c, i) => { i[0][3] = "1 Reel and 2 Stories; 30-day category exclusivity"; }) },
    { file: "d8_08_two_managers.xlsx", why: "8.8", sheets: edit((_c, i) => { for (const k of [3, 4, 5]) i[k][5] = "second.manager@example.com"; }) },
    { file: "d11_08_formula_name.xlsx", why: "11.8", sheets: edit((c) => { c[0][1] = { formula: 'HYPERLINK("http://evil.example","Riya")' }; }) },
  ];
}

export async function buildXlsx(spec: FixtureSpec): Promise<Buffer> {
  if (spec.raw) return spec.raw;
  const wb = new ExcelJS.Workbook();
  for (const s of spec.sheets ?? []) {
    const ws = wb.addWorksheet(s.name);
    for (const r of s.rows) ws.addRow(r.map((v) => (typeof v === "object" ? { formula: v.formula, result: "Riya" } : v)));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
