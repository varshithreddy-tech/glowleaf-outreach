import { describe, it, expect } from "vitest";
import { parseRoster } from "../lib/parse-roster";
import { validateRoster } from "../lib/validate";
import { fixtureSpecs, buildXlsx } from "../evals/fixtures-spec";

const NOW = new Date("2026-12-01T06:00:00Z");

async function check(file: string) {
  const spec = fixtureSpecs().find((s) => s.file === file)!;
  const parsed = await parseRoster(await buildXlsx(spec));
  if (!parsed.ok) return { ok: false, errors: [parsed.error], warnings: [] as string[], creators: [], invites: [] };
  return validateRoster(parsed.sheets, NOW);
}
const joined = (r: { errors: string[] }) => r.errors.join(" | ");

describe("D1 file validation", () => {
  it("1.1 valid", async () => {
    const r = await check("valid.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.invites).toHaveLength(6);
  });
  it("1.2 Invitations missing", async () => expect(joined(await check("d1_02_no_invitations_sheet.xlsx"))).toMatch(/Invitations/));
  it("1.3 Creators missing", async () => expect(joined(await check("d1_03_no_creators_sheet.xlsx"))).toMatch(/Creators/));
  it("1.4 unknown creator names INV-003 and C999", async () => {
    const e = joined(await check("d1_04_unknown_creator.xlsx"));
    expect(e).toMatch(/INV-003/);
    expect(e).toMatch(/C999/);
  });
  it("1.5 blank email names C002", async () => expect(joined(await check("d1_05_blank_email.xlsx"))).toMatch(/C002/));
  it("1.6 blank manager names INV-002", async () => expect(joined(await check("d1_06_blank_manager.xlsx"))).toMatch(/INV-002/));
  it("1.7 lists both problems", async () => {
    const e = joined(await check("d1_07_two_problems.xlsx"));
    expect(e).toMatch(/C999/);
    expect(e).toMatch(/C002/);
  });
  it("1.8 sheet names case/space-insensitive", async () => expect((await check("d1_08_sheet_names_case_space.xlsx")).errors).toEqual([]));
  it("1.9 missing max_fee column", async () => expect(joined(await check("d1_09_missing_max_fee_column.xlsx"))).toMatch(/max_fee/));
  it("1.10 fee words / blank", async () => {
    expect(joined(await check("d1_10a_fee_words.xlsx"))).toMatch(/C001.*standard_fee/);
    expect(joined(await check("d1_10b_fee_blank.xlsx"))).toMatch(/C001.*standard_fee/);
  });
  it("1.11 std > max", async () => expect(joined(await check("d1_11_std_above_max.xlsx"))).toMatch(/C001/));
  it("1.12 duplicate invite", async () => expect(joined(await check("d1_12_duplicate_invite.xlsx"))).toMatch(/INV-001/));
  it("1.13 duplicate creator", async () => expect(joined(await check("d1_13_duplicate_creator.xlsx"))).toMatch(/C001/));
  it("1.14 invalid email", async () => expect(joined(await check("d1_14_invalid_email.xlsx"))).toMatch(/C001/));
  it("1.15 headers only", async () => expect(joined(await check("d1_15_headers_only.xlsx"))).toMatch(/no invitations/i));
  it("1.16 not Excel", async () => {
    for (const f of ["d1_16a_pdf_renamed.xlsx", "d1_16b_csv.xlsx", "d1_16c_empty.xlsx", "d1_16d_corrupt_zip.xlsx"]) {
      const r = await check(f);
      expect(r.ok).toBe(false);
      expect(joined(r)).toMatch(/Excel|empty/i);
    }
  });
  it("1.17 IDs trimmed", async () => {
    const r = await check("d1_17_ids_with_spaces.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.invites[0].invite_id).toBe("INV-001");
  });
  it("lower-case invite IDs are normalised to INV-", () => {
    const r = validateRoster([
      { name: "Creators", rows: [["creator_id", "name", "email", "niche", "standard_fee", "max_fee"], ["c002", "Togari", "t@example.com", "", "6000", "12000"]] },
      { name: "Invitations", rows: [["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"], ["inv-003", "c002", "Glow", "1 Reel", "2026-12-15", "m@example.com"], ["Inv-002", "c002", "Glow", "1 Reel", "2026-12-15", "m@example.com"]] },
    ], NOW);
    expect(r.errors).toEqual([]);
    expect(r.invites.map((i) => i.invite_id)).toEqual(["INV-003", "INV-002"]);
  });
  it("1.18 fees as text", async () => {
    const r = await check("d1_18_fees_as_text.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.creators[0].standard_fee).toBe(10000);
  });
  it("1.19 extra columns/sheets ignored", async () => expect((await check("d1_19_extra_columns_sheet.xlsx")).errors).toEqual([]));
  it("1.21 past deadline → warning only", async () => {
    const r = await check("d1_21_past_deadline.xlsx");
    expect(r.errors).toEqual([]);
    expect(r.warnings.join(" ")).toMatch(/past/);
  });
  it("11.8 formula kept as literal text", async () => {
    const r = await check("d11_08_formula_name.xlsx");
    expect(r.creators[0].name).toBe('=HYPERLINK("http://evil.example","Riya")');
  });
});
