// The manager's one summary email: one line per invitation, file order, exact format.
import { sql, logEvent, runNow, type RunRow, type InviteRow } from "./db";
import { isFinal } from "./rules";
import { sendEmail } from "./mailer";
import { summaryEmail } from "./templates";

export interface SummaryInvite {
  invite_id: string;
  status: string;
  fee: number | null;
  position: number;
}

/** Pure: `INV-001 | CONFIRMED | 12000` lines in file order. */
export function summaryLines(invites: SummaryInvite[]): string[] {
  return [...invites]
    .sort((a, b) => a.position - b.position)
    .map((i) => `${i.invite_id} | ${i.status} | ${i.status === "CONFIRMED" && i.fee != null ? String(Math.round(i.fee)) : "-"}`);
}

export const SUMMARY_LINE_RE = /^INV-[A-Za-z0-9-]+ \| (CONFIRMED|DECLINED|NO_RESPONSE|ESCALATED) \| (\d+|-)$/;

/** Send each manager their summary once all of their invites are final. Safe to call any time. */
export async function maybeSendSummaries(run: RunRow): Promise<void> {
  if (run.status !== "accepted") return;
  const invites = (await sql()`SELECT * FROM invites WHERE run_id = ${run.id} ORDER BY position`) as InviteRow[];
  if (invites.length === 0) return;
  const byManager = new Map<string, InviteRow[]>();
  for (const i of invites) {
    const list = byManager.get(i.manager_email) ?? [];
    list.push(i);
    byManager.set(i.manager_email, list);
  }
  for (const [manager, list] of byManager) {
    if (!list.every((i) => isFinal(i.status))) continue;
    const lines = summaryLines(list);
    // Claim the summary slot first: the primary key makes "exactly once" a database guarantee.
    // Record the summary on the run's clock, so it matches the summary email's timestamp.
    const at = runNow(run);
    const claimed = await sql()`
      INSERT INTO summaries (run_id, manager_email, lines, sent_at)
      VALUES (${run.id}, ${manager}, ${JSON.stringify(lines)}::jsonb, ${at.toISOString()}::timestamptz)
      ON CONFLICT DO NOTHING RETURNING run_id`;
    if (claimed.length === 0) continue;
    const res = await sendEmail({ run, to: manager, email: summaryEmail(lines), at, newThread: true });
    await logEvent(run.id, null, "summary_sent", { manager, lines, result: res });
  }
  if (invites.every((i) => isFinal(i.status))) {
    await sql()`UPDATE runs SET completed_at = COALESCE(completed_at, now()) WHERE id = ${run.id}`;
  }
}
