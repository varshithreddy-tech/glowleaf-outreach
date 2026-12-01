// Input layer, part 2: check the roster. Collects ALL problems, never stops at the first.
import { normaliseName, type Sheet } from "./parse-roster";
import { parseRosterFee } from "./fees";

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface Invitation {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  position: number;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  creators: Creator[];
  invites: Invitation[];
  /** Valid manager emails found anywhere in the file (used to report a rejected upload). */
  managerEmails: string[];
}

export const CREATOR_COLS = ["creator_id", "name", "email", "standard_fee", "max_fee"] as const;
export const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"] as const;

const EMAIL_RE = /^[^\s@<>()",;:]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;
export const isValidEmail = (e: string) => EMAIL_RE.test(e.trim());

function findSheet(sheets: Sheet[], want: string): Sheet | undefined {
  return sheets.find((s) => normaliseName(s.name) === want);
}

function table(sheet: Sheet, required: readonly string[], label: string, errors: string[]) {
  const [header = [], ...body] = sheet.rows;
  const idx: Record<string, number> = {};
  header.forEach((h, i) => {
    const k = normaliseName(h);
    if (k && idx[k] === undefined) idx[k] = i;
  });
  const missing = required.filter((c) => idx[c] === undefined);
  for (const m of missing) errors.push(`${label} sheet is missing the required column "${m}".`);
  const rows = body.map((r) => {
    const o: Record<string, string> = {};
    for (const [k, i] of Object.entries(idx)) o[k] = (r[i] ?? "").trim();
    return o;
  });
  return { rows, missing };
}

/** Today's date in India (Mesa / Glowleaf run on IST). */
export function todayIST(now = new Date()): string {
  const d = new Date(now.getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 10);
}

function parseDeadline(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // DD/MM/YYYY (India)
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(t);
  if (!isNaN(d.getTime()) && /\d{4}/.test(t)) return d.toISOString().slice(0, 10);
  return null;
}

export function validateRoster(sheets: Sheet[], now = new Date()): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const creators: Creator[] = [];
  const invites: Invitation[] = [];
  const managerEmails = new Set<string>();

  const cs = findSheet(sheets, "creators");
  const is = findSheet(sheets, "invitations");
  if (!cs) errors.push('Missing sheet "Creators".');
  if (!is) errors.push('Missing sheet "Invitations".');

  // ---- Creators
  const creatorById = new Map<string, Creator>();
  if (cs) {
    const { rows, missing } = table(cs, CREATOR_COLS, "Creators", errors);
    if (rows.length === 0) errors.push("Creators sheet has no creator rows.");
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const line = i + 2;
      const id = (r.creator_id ?? "").trim();
      if (!id) {
        errors.push(`Creators row ${line}: creator_id is blank.`);
        return;
      }
      if (seen.has(id)) {
        errors.push(`Duplicate creator_id ${id} (Creators rows ${seen.get(id)} and ${line}).`);
        return;
      }
      seen.set(id, line);
      const email = (r.email ?? "").trim();
      if (!missing.includes("email")) {
        if (!email) errors.push(`Creator ${id} has no email.`);
        else if (!isValidEmail(email)) errors.push(`Creator ${id} has an invalid email "${email}".`);
      }
      const std = parseRosterFee(r.standard_fee ?? "");
      const max = parseRosterFee(r.max_fee ?? "");
      if (!missing.includes("standard_fee") && std === null)
        errors.push(`Creator ${id}: standard_fee "${r.standard_fee ?? ""}" is blank or not a number.`);
      if (!missing.includes("max_fee") && max === null)
        errors.push(`Creator ${id}: max_fee "${r.max_fee ?? ""}" is blank or not a number.`);
      if (std !== null && max !== null && std > max)
        errors.push(`Creator ${id}: standard_fee ${std} is higher than max_fee ${max}.`);
      if (!(r.name ?? "").trim() && !missing.includes("name")) warnings.push(`Creator ${id} has no name.`);
      const c: Creator = {
        creator_id: id,
        name: (r.name ?? "").trim() || id,
        email: email.toLowerCase(),
        niche: (r.niche ?? "").trim(),
        standard_fee: std ?? 0,
        max_fee: max ?? 0,
      };
      creatorById.set(id, c);
      creators.push(c);
    });
  }

  // ---- Invitations
  if (is) {
    const { rows, missing } = table(is, INVITE_COLS, "Invitations", errors);
    if (rows.length === 0) errors.push("Invitations sheet has no invitations (no rows under the header).");
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const line = i + 2;
      // Invite IDs are case-insensitive: "inv-003" is stored as "INV-003" so subjects start with "[INV-".
      const id = (r.invite_id ?? "").trim().replace(/\s+/g, "").toUpperCase();
      const cid = (r.creator_id ?? "").trim();
      if (!id) {
        errors.push(`Invitations row ${line}: invite_id is blank.`);
        return;
      }
      if (!/^INV-[A-Za-z0-9-]+$/i.test(id)) warnings.push(`Invitation ${id}: invite_id does not look like INV-xxx.`);
      if (seen.has(id)) {
        errors.push(`Duplicate invite_id ${id} (Invitations rows ${seen.get(id)} and ${line}).`);
        return;
      }
      seen.set(id, line);
      if (!missing.includes("creator_id")) {
        if (!cid) errors.push(`Invitation ${id} has no creator_id.`);
        else if (cs && !creatorById.has(cid))
          errors.push(`Invitation ${id} is for creator ${cid}, who is not on the Creators sheet.`);
      }
      const mgr = (r.manager_email ?? "").trim();
      if (!missing.includes("manager_email")) {
        if (!mgr) errors.push(`Invitation ${id} has no manager_email.`);
        else if (!isValidEmail(mgr)) errors.push(`Invitation ${id} has an invalid manager_email "${mgr}".`);
        else managerEmails.add(mgr.toLowerCase());
      }
      const deadline = (r.post_deadline ?? "").trim();
      if (!missing.includes("post_deadline")) {
        if (!deadline) warnings.push(`Invitation ${id} has no post_deadline.`);
        else {
          const d = parseDeadline(deadline);
          if (!d) warnings.push(`Invitation ${id}: post_deadline "${deadline}" is not a recognisable date.`);
          else if (d < todayIST(now)) warnings.push(`Invitation ${id}: post_deadline ${deadline} is in the past.`);
        }
      }
      if (!missing.includes("campaign") && !(r.campaign ?? "").trim()) warnings.push(`Invitation ${id} has no campaign.`);
      if (!missing.includes("deliverables") && !(r.deliverables ?? "").trim()) warnings.push(`Invitation ${id} has no deliverables.`);
      invites.push({
        invite_id: id,
        creator_id: cid,
        campaign: (r.campaign ?? "").trim(),
        deliverables: (r.deliverables ?? "").trim(),
        post_deadline: deadline,
        manager_email: mgr.toLowerCase(),
        position: invites.length,
      });
    });
  }

  return { ok: errors.length === 0, errors, warnings, creators, invites, managerEmails: [...managerEmails] };
}
