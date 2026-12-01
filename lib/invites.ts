// Shared helpers: per-invite lock, loading invite + creator, applying a state update.
import { sql, type CreatorRow, type InviteRow } from "./db";
import type { Ctx } from "./templates";

/** Lock one invite (row-level lease) so inbound replies and timers never interleave. */
export async function lockInvite(runId: string, inviteId: string, waitMs = 25_000): Promise<InviteRow | null> {
  const start = Date.now();
  for (;;) {
    const rows = (await sql()`
      UPDATE invites SET lock_until = now() + interval '90 seconds'
      WHERE run_id = ${runId} AND invite_id = ${inviteId} AND (lock_until IS NULL OR lock_until < now())
      RETURNING *`) as InviteRow[];
    if (rows[0]) return rows[0];
    if (Date.now() - start > waitMs) return null;
    await new Promise((r) => setTimeout(r, 300));
  }
}

export async function unlockInvite(runId: string, inviteId: string) {
  await sql()`UPDATE invites SET lock_until = NULL WHERE run_id = ${runId} AND invite_id = ${inviteId}`;
}

export async function getCreator(runId: string, creatorId: string): Promise<CreatorRow | null> {
  const rows = (await sql()`SELECT * FROM creators WHERE run_id = ${runId} AND creator_id = ${creatorId}`) as CreatorRow[];
  return rows[0] ?? null;
}

export function ctxOf(inv: InviteRow, c: CreatorRow): Ctx {
  return {
    invite_id: inv.invite_id,
    campaign: inv.campaign || "",
    deliverables: inv.deliverables || "",
    post_deadline: inv.post_deadline || "",
    name: c.name,
  };
}

export interface InvitePatch {
  status?: string;
  fee?: number | null;
  offer?: number;
  counter_used?: boolean;
  clarification_used?: boolean;
  reminder_sent?: boolean;
  creator_replied?: boolean;
  last_outbound_at?: Date;
  final?: boolean;
}

export async function patchInvite(runId: string, inviteId: string, p: InvitePatch, at: Date) {
  await sql()`
    UPDATE invites SET
      status = COALESCE(${p.status ?? null}, status),
      fee = CASE WHEN ${p.fee !== undefined}::boolean THEN ${p.fee ?? null}::int ELSE fee END,
      offer = COALESCE(${p.offer ?? null}::int, offer),
      counter_used = COALESCE(${p.counter_used ?? null}::boolean, counter_used),
      clarification_used = COALESCE(${p.clarification_used ?? null}::boolean, clarification_used),
      reminder_sent = COALESCE(${p.reminder_sent ?? null}::boolean, reminder_sent),
      creator_replied = COALESCE(${p.creator_replied ?? null}::boolean, creator_replied),
      last_outbound_at = COALESCE(${p.last_outbound_at ? p.last_outbound_at.toISOString() : null}::timestamptz, last_outbound_at),
      final_at = CASE WHEN ${!!p.final}::boolean THEN COALESCE(final_at, ${at.toISOString()}::timestamptz) ELSE final_at END
    WHERE run_id = ${runId} AND invite_id = ${inviteId}`;
}
