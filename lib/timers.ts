// Silence handling: one reminder after T1, then close after T2. Uses the run's clock so tests can
// fast-forward. Reminders are timestamped when they are actually sent.
import { config } from "./config";
import { sql, logEvent, runNow, type RunRow, type InviteRow } from "./db";
import { timerDecision, isFinal, type Status } from "./rules";
import { sendEmail } from "./mailer";
import { reminderEmail } from "./templates";
import { lockInvite, unlockInvite, getCreator, ctxOf, patchInvite } from "./invites";
import { maybeSendSummaries } from "./summary";

export async function runTimers(run: RunRow, deadline = Infinity): Promise<number> {
  if (run.status !== "accepted") return 0;
  const now = runNow(run);
  const t1 = config.reminderAfterMin;
  const t2 = config.closeAfterReminderMin;
  const pending = (await sql()`
    SELECT * FROM invites WHERE run_id = ${run.id}
      AND status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')
    ORDER BY position`) as InviteRow[];
  let changes = 0;
  for (const p of pending) {
    if (Date.now() > deadline) break; // budget used up; the next poll continues
    // Cheap pre-check before taking the lock.
    const pre = timerDecision(toTimerState(p), now.getTime(), t1, t2);
    if (pre.action === "NONE") continue;
    const inv = await lockInvite(run.id, p.invite_id, 5_000);
    if (!inv) continue;
    try {
      // Up to two steps per call: a catch-up tick can be both "remind" and "close".
      let cur: InviteRow = inv;
      for (let step = 0; step < 2; step++) {
        if (isFinal(cur.status)) break;
        const d = timerDecision(toTimerState(cur), now.getTime(), t1, t2);
        if (d.action === "NONE") break;
        // Timestamp at the run clock now: T2 is measured from when the reminder actually went out.
        const at = now;
        if (d.action === "REMIND") {
          const creator = await getCreator(run.id, cur.creator_id);
          if (creator) {
            const res = await sendEmail({ run, invite: cur, creator, to: creator.email, email: reminderEmail(ctxOf(cur, creator), cur.offer), at });
            await logEvent(run.id, cur.invite_id, "reminder", { result: res });
          }
          // The reminder is used even if sending was refused: never two reminders.
          await patchInvite(run.id, cur.invite_id, { status: "REMINDER_SENT", reminder_sent: true, last_outbound_at: at }, at);
        } else {
          await patchInvite(run.id, cur.invite_id, { status: d.status, final: true }, at);
          await logEvent(run.id, cur.invite_id, "timer_close", { status: d.status });
        }
        changes++;
        cur = ((await sql()`SELECT * FROM invites WHERE run_id = ${run.id} AND invite_id = ${cur.invite_id}`) as InviteRow[])[0];
      }
    } finally {
      await unlockInvite(run.id, p.invite_id);
    }
  }
  await maybeSendSummaries(run);
  return changes;
}

function toTimerState(i: InviteRow) {
  return {
    status: i.status as Status,
    standardFee: 0,
    maxFee: 0,
    offer: i.offer,
    counterUsed: i.counter_used,
    clarificationUsed: i.clarification_used,
    reminderSent: i.reminder_sent,
    creatorReplied: i.creator_replied,
    lastOutboundAt: i.last_outbound_at ? new Date(i.last_outbound_at).getTime() : Date.now(),
  };
}

/** Timers for every recent active run (used by /api/poll). */
export async function runAllTimers(budgetMs = 40_000): Promise<number> {
  // Only runs with at least one open invite whose next timer is due (live runs first).
  const minGap = Math.min(config.reminderAfterMin, config.closeAfterReminderMin);
  const runs = (await sql()`
    SELECT r.* FROM runs r
    WHERE r.status = 'accepted' AND r.completed_at IS NULL
      AND ((r.mode = 'live' AND r.created_at > now() - interval '3 days') OR (r.mode = 'test' AND r.created_at > now() - interval '3 hours'))
      AND EXISTS (
        SELECT 1 FROM invites i WHERE i.run_id = r.id
          AND i.status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')
          AND i.last_outbound_at + make_interval(mins => ${minGap}) <= now() + make_interval(secs => r.clock_offset_min * 60))
    ORDER BY (r.mode = 'live') DESC, r.created_at DESC LIMIT 100`) as RunRow[];
  let n = 0;
  const start = Date.now();
  for (const r of runs) {
    if (Date.now() - start > budgetMs) break; // the next poll continues
    n += await runTimers(r, start + budgetMs);
  }
  return n;
}
