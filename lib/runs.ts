// Upload → validate → create run → send offers. And the run view returned by /api/runs/{id}.
import crypto from "node:crypto";
import { sql, logEvent, getRun, runNow, type RunRow, type InviteRow, type MessageRow, type CreatorRow } from "./db";
import { parseRoster } from "./parse-roster";
import { validateRoster } from "./validate";
import { sendEmail } from "./mailer";
import { offerEmail, fileErrorEmail } from "./templates";
import { ctxOf, patchInvite } from "./invites";
import { maybeSendSummaries, summaryLines } from "./summary";
import { isFinal } from "./rules";
import { runTimers } from "./timers";
import { pollInbox } from "./inbound";

export interface UploadResponse {
  run_id: string;
  mode: "live" | "test";
  status: "accepted" | "rejected";
  errors: string[];
  warnings: string[];
  invites: { invite_id: string; creator_id: string; status: string }[];
  duplicate_of?: string;
  note?: string;
}

function newRunId() {
  return "run_" + crypto.randomBytes(6).toString("hex");
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const item = items[i++];
        await fn(item);
      }
    }),
  );
}

export async function createRun(file: Buffer, fileName: string, mode: "live" | "test", fresh: boolean, source: "user" | "eval" = "user"): Promise<UploadResponse> {
  const hash = crypto.createHash("sha256").update(file).digest("hex");
  const parsed = await parseRoster(file);
  const validation = parsed.ok ? validateRoster(parsed.sheets) : null;
  const errors = parsed.ok ? validation!.errors : [parsed.error];
  const warnings = validation?.warnings ?? [];

  if (errors.length) {
    const id = newRunId();
    await sql()`INSERT INTO runs (id, mode, status, file_name, file_hash, errors, warnings, source)
                VALUES (${id}, ${mode}, 'rejected', ${fileName}, ${hash}, ${JSON.stringify(errors)}::jsonb, ${JSON.stringify(warnings)}::jsonb, ${source})`;
    const run = (await getRun(id))!;
    await logEvent(id, null, "upload_rejected", { errors });
    // Tell every valid manager in the file. No creator is ever contacted (the mailer also refuses).
    for (const m of validation?.managerEmails ?? []) {
      await sendEmail({ run, to: m, email: fileErrorEmail(errors), at: runNow(run), newThread: true });
    }
    return { run_id: id, mode, status: "rejected", errors, warnings, invites: [] };
  }

  const v = validation!;
  // Re-uploading the same file while its run is still open must not double-send.
  if (!fresh) {
    const dup = (await sql()`
      SELECT * FROM runs WHERE mode = ${mode} AND file_hash = ${hash} AND status = 'accepted'
        AND completed_at IS NULL AND created_at > now() - interval '24 hours'
      ORDER BY created_at DESC LIMIT 1`) as RunRow[];
    if (dup[0]) {
      const inv = (await sql()`SELECT invite_id, creator_id, status FROM invites WHERE run_id = ${dup[0].id} ORDER BY position`) as UploadResponse["invites"];
      await logEvent(dup[0].id, null, "duplicate_upload", { file_name: fileName });
      return {
        run_id: dup[0].id, mode, status: "accepted", errors: [], warnings: dup[0].warnings ?? [], invites: inv,
        duplicate_of: dup[0].id,
        note: "Same file is already being processed in this run; no offers were re-sent.",
      };
    }
  }

  const id = newRunId();
  await sql()`INSERT INTO runs (id, mode, status, file_name, file_hash, errors, warnings, source)
              VALUES (${id}, ${mode}, 'accepted', ${fileName}, ${hash}, '[]'::jsonb, ${JSON.stringify(warnings)}::jsonb, ${source})`;
  const run = (await getRun(id))!;
  const now = runNow(run);

  const invited = new Set(v.invites.map((i) => i.creator_id));
  const creators = v.creators.filter((c) => invited.has(c.creator_id));
  if (creators.length) {
    await sql()`
      INSERT INTO creators (run_id, creator_id, name, email, niche, standard_fee, max_fee)
      SELECT ${id}, x.creator_id, x.name, x.email, x.niche, x.standard_fee, x.max_fee
      FROM jsonb_to_recordset(${JSON.stringify(creators)}::jsonb)
        AS x(creator_id text, name text, email text, niche text, standard_fee int, max_fee int)`;
  }
  const byId = new Map(creators.map((c) => [c.creator_id, c]));
  const inviteRows = v.invites.map((i) => ({ ...i, offer: byId.get(i.creator_id)!.standard_fee }));
  await sql()`
    INSERT INTO invites (run_id, invite_id, creator_id, campaign, deliverables, post_deadline, manager_email, position, status, offer, last_outbound_at)
    SELECT ${id}, x.invite_id, x.creator_id, x.campaign, x.deliverables, x.post_deadline, x.manager_email, x.position, 'OFFER_SENT', x.offer, ${now.toISOString()}::timestamptz
    FROM jsonb_to_recordset(${JSON.stringify(inviteRows)}::jsonb)
      AS x(invite_id text, creator_id text, campaign text, deliverables text, post_deadline text, manager_email text, position int, offer int)`;
  await logEvent(id, null, "upload_accepted", { file_name: fileName, invites: inviteRows.length, warnings });

  const invites = (await sql()`SELECT * FROM invites WHERE run_id = ${id} ORDER BY position`) as InviteRow[];
  const creatorRows = new Map(((await sql()`SELECT * FROM creators WHERE run_id = ${id}`) as CreatorRow[]).map((c) => [c.creator_id, c]));

  await pool(invites, mode === "live" ? 4 : 25, async (inv) => {
    const c = creatorRows.get(inv.creator_id)!;
    const res = await sendEmail({ run, invite: inv, creator: c, to: c.email, email: offerEmail(ctxOf(inv, c), c.standard_fee), at: now });
    if (!res.ok && res.refused.includes("suppressed")) {
      // Opted out earlier: never emailed again.
      await patchInvite(id, inv.invite_id, { status: "DECLINED", final: true }, now);
      await logEvent(id, inv.invite_id, "skipped_suppressed", { email: c.email });
    } else if (!res.ok) await logEvent(id, inv.invite_id, "offer_not_sent", { reason: res.refused });
  });

  await maybeSendSummaries(run);
  const final = (await sql()`SELECT invite_id, creator_id, status FROM invites WHERE run_id = ${id} ORDER BY position`) as UploadResponse["invites"];
  return { run_id: id, mode, status: "accepted", errors: [], warnings, invites: final };
}

export async function advanceClock(run: RunRow, minutes: number) {
  await sql()`UPDATE runs SET clock_offset_min = clock_offset_min + ${minutes} WHERE id = ${run.id}`;
  await logEvent(run.id, null, "clock_advanced", { minutes });
  const fresh = (await getRun(run.id))!;
  await runTimers(fresh);
  return fresh;
}

export async function runView(id: string, opts: { poll: boolean } = { poll: true }) {
  let run = await getRun(id);
  if (!run) return null;
  let poll: unknown = null;
  if (run.status === "accepted" && !run.completed_at) {
    if (opts.poll && run.mode === "live") {
      try {
        const p = await pollInbox();
        poll = { ok: p.ok, fetched: p.fetched, handled: p.handled, skipped: p.skipped, error: p.error };
      } catch (e) {
        poll = { ok: false, error: String((e as Error)?.message || e) };
      }
    }
    await runTimers(run);
    run = (await getRun(id))!;
  }
  const invites = (await sql()`SELECT * FROM invites WHERE run_id = ${id} ORDER BY position`) as InviteRow[];
  const creatorMap = new Map(((await sql()`SELECT * FROM creators WHERE run_id = ${id}`) as CreatorRow[]).map((c) => [c.creator_id, c]));
  const msgs = (await sql()`SELECT * FROM messages WHERE run_id = ${id} ORDER BY sent_at, id`) as MessageRow[];
  const summaries = (await sql()`SELECT manager_email, lines, sent_at FROM summaries WHERE run_id = ${id} ORDER BY sent_at`) as { manager_email: string; lines: string[]; sent_at: string }[];
  const allFinal = invites.length > 0 && invites.every((i) => isFinal(i.status));
  const managers = new Set(invites.map((i) => i.manager_email));
  const status = run.status === "rejected" ? "rejected" : allFinal && summaries.length >= managers.size ? "complete" : "in_progress";
  const summaryAll = summaries.length && summaries.length >= managers.size ? summaryLines(invites) : null;

  return {
    run_id: run.id,
    mode: run.mode,
    status,
    file_name: run.file_name,
    created_at: run.created_at,
    clock: runNow(run).toISOString(),
    clock_offset_min: Number(run.clock_offset_min),
    errors: run.errors ?? [],
    warnings: run.warnings ?? [],
    invites: invites.map((i) => ({
      invite_id: i.invite_id,
      creator_id: i.creator_id,
      status: i.status,
      fee: i.status === "CONFIRMED" ? i.fee : null,
      offer: i.offer,
      counter_used: i.counter_used,
      clarification_used: i.clarification_used,
      reminder_sent: i.reminder_sent,
      manager_email: i.manager_email,
      campaign: i.campaign,
      deliverables: i.deliverables,
      post_deadline: i.post_deadline,
      creator_name: creatorMap.get(i.creator_id)?.name ?? null,
      creator_email: creatorMap.get(i.creator_id)?.email ?? null,
      standard_fee: creatorMap.get(i.creator_id)?.standard_fee ?? null,
      max_fee: creatorMap.get(i.creator_id)?.max_fee ?? null,
    })),
    emails: msgs
      .filter((m) => m.direction === "out")
      .map((m) => ({ invite_id: m.invite_id, to: m.to_addr, subject: m.subject, body: m.body, kind: m.kind, sent_at: m.sent_at, delivery: m.delivery, error: m.error, message_id: m.message_id })),
    inbound: msgs
      .filter((m) => m.direction === "in")
      .map((m) => ({ invite_id: m.invite_id, from: m.from_addr, subject: m.subject, body: m.body, kind: m.kind, received_at: m.sent_at })),
    summary: summaryAll,
    summaries: summaries.map((s) => ({ manager_email: s.manager_email, lines: s.lines, sent_at: s.sent_at })),
    poll,
  };
}

export async function listRuns(limit = 20, includeEval = false) {
  return (await sql()`
    SELECT r.id AS run_id, r.mode, r.status, r.file_name, r.created_at, r.completed_at,
      (SELECT count(*)::int FROM invites i WHERE i.run_id = r.id) AS invites
    FROM runs r WHERE ${includeEval}::boolean OR r.source <> 'eval'
    ORDER BY r.created_at DESC LIMIT ${limit}`) as {
    run_id: string; mode: string; status: string; file_name: string; created_at: string; completed_at: string | null; invites: number;
  }[];
}
