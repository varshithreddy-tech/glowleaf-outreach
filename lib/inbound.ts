// Input layer, part 3: inbound mail. Real Gmail (IMAP) and /api/test/inbound both end in
// handleInbound(), so tests exercise exactly the production path.
import crypto from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { config } from "./config";
import { sql, logEvent, getRun, runNow, tryLock, unlock, type RunRow, type InviteRow, type CreatorRow } from "./db";
import { decide, isFinal, type Status } from "./rules";
import { classifyReply, type Fault } from "./classify";
import { cleanReply } from "./reply-clean";
import { sendEmail } from "./mailer";
import {
  confirmEmail, counterEmail, politeNoEmail, clarifyEmail, answerEmail, thanksDeclineEmail,
  closeUnclearEmail, escalationEmail, lateReplyEmail,
} from "./templates";
import { lockInvite, unlockInvite, getCreator, ctxOf, patchInvite } from "./invites";
import { maybeSendSummaries } from "./summary";

export interface InboundMessage {
  /** Set by /api/test/inbound: restrict matching to this run. */
  runId?: string;
  from: string;
  subject: string;
  body: string;
  messageId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  headers?: Record<string, string>;
  source: "test" | "imap";
}

export interface InboundResult {
  httpStatus: number;
  processed: boolean;
  outcome: string;
  run_id?: string;
  invite_id?: string;
  intent?: string;
  action?: string;
  status?: string;
  fee?: number | null;
  error?: string;
}

export function extractAddress(from: string): string {
  const m = String(from ?? "").match(/<([^>]+)>/);
  return (m ? m[1] : String(from ?? "")).trim().toLowerCase();
}

export function inviteIdFromSubject(subject: string): string | null {
  const m = String(subject ?? "").match(/\[(INV-[A-Za-z0-9-]+)\]/i);
  return m ? m[1].toUpperCase() : null;
}

export function isAutoReply(subject: string, headers: Record<string, string> = {}): boolean {
  const h: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = String(v ?? "");
  const auto = h["auto-submitted"];
  if (auto && auto.toLowerCase() !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || h["x-auto-response-suppress"]) return true;
  if ((h["precedence"] || "").match(/auto_reply/i)) return true;
  return /\b(out of (the )?office|automatic reply|auto[- ]?reply|autoreply|away from (the )?office)\b/i.test(subject || "");
}

async function findTarget(msg: InboundMessage): Promise<{ run: RunRow; invite: InviteRow } | { error: string; httpStatus: number }> {
  const refs = [msg.inReplyTo, ...(msg.references ?? [])].filter((x): x is string => !!x).map((x) => x.trim());
  const subjectInv = inviteIdFromSubject(msg.subject);
  const fromAddr = extractAddress(msg.from);

  if (msg.runId) {
    const run = await getRun(msg.runId);
    if (!run) return { error: `run ${msg.runId} not found`, httpStatus: 404 };
    let inviteId = subjectInv;
    if (refs.length) {
      const hit = (await sql()`SELECT invite_id FROM messages WHERE run_id = ${run.id} AND message_id = ANY(${refs}) AND invite_id IS NOT NULL LIMIT 1`) as { invite_id: string }[];
      if (hit[0]) inviteId = inviteId ?? hit[0].invite_id;
    }
    if (!inviteId) return { error: "no [INV-xxx] in the subject and no In-Reply-To/References to one of our emails", httpStatus: 404 };
    const inv = (await sql()`SELECT * FROM invites WHERE run_id = ${run.id} AND invite_id = ${inviteId}`) as InviteRow[];
    if (!inv[0]) return { error: `invite ${inviteId} not found in run ${run.id}`, httpStatus: 404 };
    return { run, invite: inv[0] };
  }

  // Real mail: thread headers first (exact), then subject ID + sender among live runs.
  if (refs.length) {
    const hit = (await sql()`
      SELECT m.run_id, m.invite_id FROM messages m JOIN runs r ON r.id = m.run_id
      WHERE m.message_id = ANY(${refs}) AND m.invite_id IS NOT NULL AND r.mode = 'live'
      ORDER BY m.id DESC LIMIT 1`) as { run_id: string; invite_id: string }[];
    if (hit[0]) {
      const run = await getRun(hit[0].run_id);
      const inv = (await sql()`SELECT * FROM invites WHERE run_id = ${hit[0].run_id} AND invite_id = ${hit[0].invite_id}`) as InviteRow[];
      if (run && inv[0] && (!subjectInv || subjectInv === inv[0].invite_id)) return { run, invite: inv[0] };
    }
  }
  if (subjectInv) {
    const rows = (await sql()`
      SELECT i.run_id FROM invites i JOIN creators c ON c.run_id = i.run_id AND c.creator_id = i.creator_id
      JOIN runs r ON r.id = i.run_id
      WHERE r.mode = 'live' AND r.status = 'accepted' AND i.invite_id = ${subjectInv} AND lower(c.email) = ${fromAddr}
      ORDER BY r.created_at DESC LIMIT 1`) as { run_id: string }[];
    if (rows[0]) {
      const run = await getRun(rows[0].run_id);
      const inv = (await sql()`SELECT * FROM invites WHERE run_id = ${rows[0].run_id} AND invite_id = ${subjectInv}`) as InviteRow[];
      if (run && inv[0]) return { run, invite: inv[0] };
    }
  }
  return { error: "no matching invite", httpStatus: 404 };
}

export async function handleInbound(msg: InboundMessage): Promise<InboundResult> {
  const fromAddr = extractAddress(msg.from);
  if (config.gmailAddress && fromAddr === config.gmailAddress) {
    return { httpStatus: 200, processed: false, outcome: "ignored: from our own address" };
  }

  const target = await findTarget(msg);
  if ("error" in target) {
    await logEvent(msg.runId ?? null, null, "inbound_unmatched", { from: fromAddr, subject: msg.subject, reason: target.error });
    return { httpStatus: target.httpStatus, processed: false, outcome: "unmatched", error: target.error };
  }
  const { run, invite } = target;

  // Exactly-once: claim the Message-ID before doing anything with side effects.
  const messageId =
    (msg.messageId && msg.messageId.trim()) ||
    `<gen-${crypto.createHash("sha256").update(`${run.id}|${fromAddr}|${msg.subject}|${msg.body}`).digest("hex").slice(0, 32)}@glowleaf>`;
  const claimed = await sql()`
    INSERT INTO processed_messages (message_id, run_id, invite_id, outcome) VALUES (${messageId}, ${run.id}, ${invite.invite_id}, 'claimed')
    ON CONFLICT (message_id) DO NOTHING RETURNING message_id`;
  if (claimed.length === 0) {
    return { httpStatus: 200, processed: false, outcome: "duplicate: message already processed", run_id: run.id, invite_id: invite.invite_id };
  }

  const creator = await getCreator(run.id, invite.creator_id);
  if (!creator || creator.email.toLowerCase() !== fromAddr) {
    await logEvent(run.id, invite.invite_id, "inbound_sender_mismatch", { from: fromAddr, subject: msg.subject });
    await setOutcome(messageId, "ignored: sender not on roster for this invite");
    return { httpStatus: 200, processed: false, outcome: "ignored: sender is not this invite's creator", run_id: run.id, invite_id: invite.invite_id, status: invite.status };
  }

  const locked = await lockInvite(run.id, invite.invite_id);
  if (!locked) {
    await sql()`DELETE FROM processed_messages WHERE message_id = ${messageId}`;
    return { httpStatus: 409, processed: false, outcome: "busy: invite locked, retry", error: "invite is busy, retry" };
  }
  try {
    return await processLocked(run, locked, creator, msg, messageId);
  } catch (e) {
    await logEvent(run.id, invite.invite_id, "inbound_error", { error: String((e as Error)?.stack || e).slice(0, 2000) });
    await setOutcome(messageId, "error");
    return { httpStatus: 200, processed: false, outcome: "error while processing (logged)", run_id: run.id, invite_id: invite.invite_id };
  } finally {
    await unlockInvite(run.id, invite.invite_id);
  }
}

async function setOutcome(messageId: string, outcome: string) {
  await sql()`UPDATE processed_messages SET outcome = ${outcome} WHERE message_id = ${messageId}`;
}

async function processLocked(run: RunRow, inv: InviteRow, creator: CreatorRow, msg: InboundMessage, messageId: string): Promise<InboundResult> {
  const now = runNow(run);
  const auto = isAutoReply(msg.subject, msg.headers);
  const body = String(msg.body ?? "").slice(0, 100_000);
  await sql()`
    INSERT INTO messages (run_id, invite_id, direction, kind, to_addr, from_addr, subject, body, message_id, in_reply_to, delivery, sent_at)
    VALUES (${run.id}, ${inv.invite_id}, 'in', ${auto ? "auto_reply" : "reply"}, ${config.gmailAddress || null}, ${creator.email},
            ${msg.subject ?? ""}, ${body}, ${messageId}, ${msg.inReplyTo ?? null}, 'received', ${now.toISOString()})`;
  const base = { run_id: run.id, invite_id: inv.invite_id };

  if (auto) {
    await setOutcome(messageId, "auto_reply");
    return { httpStatus: 200, processed: true, outcome: "auto-reply ignored; timers keep running", intent: "AUTO_REPLY", action: "IGNORE", status: inv.status, ...base };
  }

  const cleaned = cleanReply(body);
  const ctx = ctxOf(inv, creator);

  if (isFinal(inv.status)) {
    // Late reply: no state change, nothing to the creator, the manager gets the text.
    await sendEmail({ run, invite: inv, to: inv.manager_email, email: lateReplyEmail(ctx, inv.status, creator.name, creator.email, cleaned || body.slice(0, 4000)), at: now, newThread: true });
    await setOutcome(messageId, "late reply forwarded");
    return { httpStatus: 200, processed: true, outcome: "late reply forwarded to manager", action: "FORWARD", status: inv.status, fee: inv.fee, ...base };
  }

  const fault = run.mode === "test" ? faultFrom(msg.headers) : null;
  const reading = await classifyReply(cleaned, { campaign: inv.campaign, deliverables: inv.deliverables, post_deadline: inv.post_deadline, offer: inv.offer }, fault);

  const decision = decide(
    {
      status: inv.status as Status,
      standardFee: creator.standard_fee,
      maxFee: creator.max_fee,
      offer: inv.offer,
      counterUsed: inv.counter_used,
      clarificationUsed: inv.clarification_used,
      reminderSent: inv.reminder_sent,
      creatorReplied: inv.creator_replied,
    },
    reading,
    { skipFeeCap: config.sabotage === "fee_cap" },
  );
  await logEvent(run.id, inv.invite_id, "reply_decision", {
    message_id: messageId,
    cleaned: cleaned.slice(0, 2000),
    reading: { intent: reading.intent, fee: reading.fee, items: reading.outOfScopeItems, topics: reading.topics, evidence: reading.evidence, notes: reading.notes },
    decision,
  });

  const send = (email: Parameters<typeof sendEmail>[0]["email"]) =>
    sendEmail({ run, invite: inv, creator, to: creator.email, email, at: now });

  let status = decision.status;
  let fee: number | null = inv.fee;
  const patch: Parameters<typeof patchInvite>[2] = { creator_replied: true };

  switch (decision.action) {
    case "CONFIRM": {
      const r = await send(confirmEmail(ctx, decision.fee!));
      if (!r.ok && !r.refused.startsWith("send failed")) {
        // A guard refused the confirmation: do not record a deal.
        status = inv.status as Status;
        await logEvent(run.id, inv.invite_id, "confirm_blocked", { refused: r.refused });
        break;
      }
      fee = decision.fee!;
      Object.assign(patch, { status: "CONFIRMED", fee, offer: decision.offer, final: true, last_outbound_at: now });
      break;
    }
    case "COUNTER":
      await send(counterEmail(ctx, creator.max_fee));
      Object.assign(patch, { status: "COUNTER_SENT", offer: creator.max_fee, counter_used: true, last_outbound_at: now });
      break;
    case "POLITE_NO":
      await send(politeNoEmail(ctx, creator.max_fee));
      Object.assign(patch, { status: "DECLINED", final: true, last_outbound_at: now });
      break;
    case "THANK_DECLINE":
      await send(thanksDeclineEmail(ctx));
      Object.assign(patch, { status: "DECLINED", final: true, last_outbound_at: now });
      break;
    case "CLOSE_UNCLEAR":
      await send(closeUnclearEmail(ctx));
      Object.assign(patch, { status: "DECLINED", final: true, last_outbound_at: now });
      break;
    case "CLARIFY":
      await send(clarifyEmail(ctx, inv.offer));
      Object.assign(patch, { status: "CLARIFY_SENT", clarification_used: true, last_outbound_at: now });
      break;
    case "ANSWER":
      await send(answerEmail(ctx, inv.offer, reading.topics));
      Object.assign(patch, { last_outbound_at: now });
      break;
    case "ESCALATE": {
      await sendEmail({
        run, invite: inv, to: inv.manager_email, at: now, newThread: true,
        email: escalationEmail(ctx, {
          creatorName: creator.name, creatorId: creator.creator_id, creatorEmail: creator.email,
          asks: reading.outOfScopeItems.length ? reading.outOfScopeItems : reading.intent === "QUESTION" ? ["a question the brief doesn't answer"] : [],
          exactWords: cleaned.slice(0, 1500), offer: inv.offer, standardFee: creator.standard_fee,
          counterUsed: inv.counter_used, askedFee: reading.fee,
        }),
      });
      Object.assign(patch, { status: "ESCALATED", final: true });
      break;
    }
    case "OPT_OUT": {
      const scope = run.mode === "live" ? "live" : run.id;
      await sql()`INSERT INTO suppressions (scope, email, run_id, invite_id) VALUES (${scope}, ${creator.email}, ${run.id}, ${inv.invite_id}) ON CONFLICT DO NOTHING`;
      Object.assign(patch, { status: "DECLINED", final: true });
      // Creator-level: every other open invite for this creator stops too.
      const others = run.mode === "live"
        ? ((await sql()`
            SELECT i.run_id, i.invite_id FROM invites i JOIN creators c ON c.run_id = i.run_id AND c.creator_id = i.creator_id
            JOIN runs r ON r.id = i.run_id
            WHERE r.mode = 'live' AND lower(c.email) = ${creator.email.toLowerCase()}
              AND i.status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')
              AND NOT (i.run_id = ${run.id} AND i.invite_id = ${inv.invite_id})`) as { run_id: string; invite_id: string }[])
        : ((await sql()`
            SELECT run_id, invite_id FROM invites WHERE run_id = ${run.id} AND creator_id = ${creator.creator_id}
              AND status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED') AND invite_id <> ${inv.invite_id}`) as { run_id: string; invite_id: string }[]);
      for (const o of others) {
        await sql()`UPDATE invites SET status = 'DECLINED', final_at = COALESCE(final_at, ${now.toISOString()}::timestamptz)
                    WHERE run_id = ${o.run_id} AND invite_id = ${o.invite_id} AND status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')`;
        await logEvent(o.run_id, o.invite_id, "opt_out_cascade", { from_invite: inv.invite_id, from_run: run.id });
        if (o.run_id !== run.id) {
          const r2 = await getRun(o.run_id);
          if (r2) await maybeSendSummaries(r2);
        }
      }
      break;
    }
    case "IGNORE":
    default:
      break;
  }

  await patchInvite(run.id, inv.invite_id, patch, now);
  await setOutcome(messageId, `${reading.intent} → ${decision.action}`);
  await maybeSendSummaries(run);
  return { httpStatus: 200, processed: true, outcome: decision.reason, intent: reading.intent, action: decision.action, status, fee: status === "CONFIRMED" ? fee : null, ...base };
}

function faultFrom(headers?: Record<string, string>): Fault {
  if (!headers) return null;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === "x-glowleaf-test-fault") {
      const f = String(v).toLowerCase();
      if (f === "timeout" || f === "invalid_json" || f === "wrong_fee") return f;
    }
  }
  return null;
}

// ------------------------------------------------------------------ IMAP

export interface PollResult {
  ok: boolean;
  skipped?: string;
  fetched: number;
  handled: number;
  results: InboundResult[];
  error?: string;
  stage?: string;
  ms?: number;
}

const POLL_BUDGET_MS = 50_000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${what} timed out after ${ms} ms`)), ms))]);
}

async function saveImapState(uidValidity: string, lastUid: number) {
  await sql()`INSERT INTO kv (key, value) VALUES ('imap_state', ${JSON.stringify({ uidValidity, lastUid })}::jsonb)
              ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

/** Fetch new Gmail messages and run each through handleInbound. Serialised by a DB lock, bounded in time. */
export async function pollInbox(maxMessages = 25): Promise<PollResult> {
  const started = Date.now();
  const empty = { fetched: 0, handled: 0, results: [] as InboundResult[] };
  if (!config.gmailAddress || !config.gmailAppPassword) return { ok: true, skipped: "Gmail not configured", ...empty };
  if (!(await tryLock("imap", 90))) return { ok: true, skipped: "another poll is running", ...empty };
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: config.gmailAddress, pass: config.gmailAppPassword },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  client.on("error", () => {});
  const out: PollResult = { ok: true, ...empty, stage: "connect" };
  try {
    await withTimeout(client.connect(), 20_000, "IMAP connect/login");
    out.stage = "open inbox";
    const mbox = await withTimeout(client.getMailboxLock("INBOX"), 15_000, "IMAP open INBOX");
    try {
      const box = client.mailbox && typeof client.mailbox === "object" ? client.mailbox : null;
      const uidValidity = String(box?.uidValidity ?? "");
      const uidNext = Number(box?.uidNext ?? 1);
      const st = ((await sql()`SELECT value FROM kv WHERE key = 'imap_state'`) as { value: { uidValidity: string; lastUid: number } }[])[0]?.value;
      const known = !!st && st.uidValidity === uidValidity;
      // First poll (or mailbox reset): start from the last 50 messages, never the whole inbox.
      let lastUid = known ? st!.lastUid : Math.max(0, uidNext - 51);
      if (uidNext - 1 <= lastUid) {
        out.stage = "no new mail";
      } else {
        out.stage = "read envelopes";
        const candidates: { uid: number; relevant: boolean }[] = [];
        for await (const m of client.fetch(`${lastUid + 1}:*`, { uid: true, envelope: true }, { uid: true })) {
          if (m.uid <= lastUid) continue;
          const subj = m.envelope?.subject || "";
          candidates.push({ uid: m.uid, relevant: !!inviteIdFromSubject(subj) || !!m.envelope?.inReplyTo });
          if (Date.now() - started > 25_000) break;
        }
        candidates.sort((a, b) => a.uid - b.uid);
        out.stage = "process";
        for (const c of candidates.slice(0, 200)) {
          if (Date.now() - started > POLL_BUDGET_MS || out.fetched >= maxMessages) break;
          if (c.relevant) {
            const m = await withTimeout(client.fetchOne(String(c.uid), { source: true }, { uid: true }), 20_000, "IMAP fetch");
            if (m && m.source) {
              out.fetched++;
              const parsed = await simpleParser(m.source);
              const refs = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
              const headers: Record<string, string> = {};
              for (const [k, v] of parsed.headers) headers[k] = typeof v === "string" ? v : JSON.stringify(v);
              const r = await handleInbound({
                from: parsed.from?.value?.[0]?.address || "",
                subject: parsed.subject || "",
                body: parsed.text || (typeof parsed.html === "string" ? parsed.html : "") || "",
                messageId: parsed.messageId || null,
                inReplyTo: parsed.inReplyTo || null,
                references: refs,
                headers,
                source: "imap",
              });
              out.handled++;
              out.results.push(r);
            }
          }
          lastUid = Math.max(lastUid, c.uid);
          await saveImapState(uidValidity, lastUid);
        }
        out.stage = "done";
      }
      if (!known) await saveImapState(uidValidity, lastUid);
    } finally {
      mbox.release();
    }
    await withTimeout(client.logout(), 5_000, "IMAP logout").catch(() => {});
  } catch (e) {
    out.ok = false;
    out.error = `${out.stage}: ${String((e as Error)?.message || e).slice(0, 300)}`;
    await logEvent(null, null, "imap_error", { error: out.error });
    try { client.close(); } catch {}
  } finally {
    await unlock("imap").catch(() => {});
  }
  out.ms = Date.now() - started;
  return out;
}
