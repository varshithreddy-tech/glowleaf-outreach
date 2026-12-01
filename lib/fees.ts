// Fee parsing happens in code, never in the LLM. The model only points at the words
// ("fee_text"); this module turns them into a rupee integer or refuses.

export type FeeParse =
  | { ok: true; value: number }
  | { ok: false; reason: "none" | "range" | "currency" | "multiple" };

const FOREIGN = /(\$|\busd\b|\bdollars?\b|€|\beur\b|\beuros?\b|£|\bgbp\b|\bpounds?\b|\baed\b|\bdirhams?\b)/i;

const AMOUNT =
  /(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand\b|grand\b|lakhs?\b|lacs?\b|l\b|crores?\b|cr\b)?/gi;

const RANGE =
  /\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|lakhs?|lacs?|l)?\s*(?:-|–|—|~|to|or)\s*(?:₹|rs\.?|inr)?\s*\d/i;
const BETWEEN = /\bbetween\b[^.?!]*\d[^.?!]*\band\b[^.?!]*\d/i;

function multiplier(unit: string | undefined): number {
  if (!unit) return 1;
  const u = unit.toLowerCase();
  if (u === "k" || u === "thousand" || u === "grand") return 1000;
  if (u.startsWith("lakh") || u.startsWith("lac") || u === "l") return 100000;
  if (u.startsWith("cr")) return 10000000;
  return 1;
}

export function normaliseFeeText(text: string): string {
  return text
    .replace(/[‒–—―−]/g, "-")
    .replace(/\/-/g, "")
    .replace(/ /g, " ")
    .trim();
}

export function parseFee(raw: string | null | undefined): FeeParse {
  if (!raw) return { ok: false, reason: "none" };
  const text = normaliseFeeText(String(raw));
  if (FOREIGN.test(text)) return { ok: false, reason: "currency" };
  if (RANGE.test(text) || BETWEEN.test(text)) return { ok: false, reason: "range" };

  const values = new Set<number>();
  for (const m of text.matchAll(AMOUNT)) {
    const digits = m[1].replace(/,/g, "");
    const n = Number(digits);
    if (!Number.isFinite(n)) continue;
    const v = Math.round(n * multiplier(m[2]));
    if (v > 0) values.add(v);
  }
  if (values.size === 0) return { ok: false, reason: "none" };
  if (values.size > 1) return { ok: false, reason: "multiple" };
  return { ok: true, value: [...values][0] };
}

/** Parse a fee cell from the roster ("₹10,000", "10000", 10000). Returns null if not a clean number. */
export function parseRosterFee(cell: string): number | null {
  const t = String(cell ?? "").trim();
  if (!t) return null;
  const cleaned = t.replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/\/-$/, "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Math.round(Number(cleaned));
  return n > 0 ? n : null;
}

/** ₹12,000 style (Indian digit grouping). */
export function formatINR(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

/** Every ₹ amount mentioned in a piece of text, as integers. Used by the mailer guard. */
export function rupeeAmountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(?:₹|\brs\.?\s?|\binr\s?)\s*(\d[\d,]*(?:\.\d+)?)/gi)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(n)) out.push(Math.round(n));
  }
  return out;
}
