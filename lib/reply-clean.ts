// Strip quoted history and signatures so the classifier only sees what the creator wrote now.

const CUT_PATTERNS: RegExp[] = [
  /^\s*On\b[^\n]{0,300}\n?[^\n]{0,300}\bwrote:\s*$/im, // Gmail / Apple: "On <date>, <name> wrote:"
  /^\s*-{2,}\s*Original Message\s*-{2,}/im,
  /^\s*-{2,}\s*Forwarded message\s*-{2,}/im,
  /^\s*From:\s.+$\n^\s*(Sent|Date):\s.+$/im, // Outlook header block
  /^\s*_{10,}\s*$/m,
  /^\s*Sent from my (iPhone|iPad|Android|phone|mobile)/im,
  /^\s*Get Outlook for /im,
  /^-- ?$/m, // RFC signature delimiter
  /^\s*Warm regards,\s*\n\s*Glowleaf Partnerships/im, // our own signature pasted back without ">"
];

export function cleanReply(raw: string): string {
  let text = String(raw ?? "").replace(/\r\n?/g, "\n");
  // Drop HTML tags if an HTML body slipped through (store text only).
  if (/<\/?(html|body|div|p|br)\b/i.test(text)) {
    text = text.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, " ");
  }
  let cut = text.length;
  for (const re of CUT_PATTERNS) {
    const m = re.exec(text);
    if (m && m.index < cut) cut = m.index;
  }
  text = text.slice(0, cut);
  text = text
    .split("\n")
    .filter((l) => !/^\s*>/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.slice(0, 8000);
}

export function normaliseForMatch(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[‘’‛`´]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[‒–—―−]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Does `needle` (model-quoted words) appear in `hay` (the cleaned reply)? Allows "..." elisions. */
export function appearsIn(needle: string, hay: string): boolean {
  const h = normaliseForMatch(hay);
  const parts = normaliseForMatch(needle)
    .split(/\.\.\.|…/)
    .map((p) => p.trim().replace(/^["']|["']$/g, "").trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((p) => h.includes(p));
}
