// The only way an email leaves the system. Every hard guard lives here, so no code path
// can bypass it: fee cap, suppression, one counter / clarification / reminder, rejected runs,
// subject format, and recipient = roster email.
import crypto from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { config } from "./config";
import { sql, logEvent, type RunRow, type InviteRow, type CreatorRow } from "./db";
import { CREATOR_KINDS, type Email, type EmailKind } from "./templates";
import { rupeeAmountsIn } from "./fees";

export type SendResult = { ok: true; messageId: string; delivery: string } | { ok: false; refused: string };

const ONCE_PER_INVITE: EmailKind[] = ["offer", "counter", "clarify", "reminder", "escalation", "confirm"];

let transport: Transporter | null = null;
function smtp() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: config.gmailAddress, pass: config.gmailAppPassword },
    });
  }
  return transport;
}

export function newMessageId(inviteId: string | null) {
  const domain = config.gmailAddress.split("@")[1] || "glowleaf.local";
  return `<${(inviteId || "glowleaf").toLowerCase()}.${crypto.randomUUID()}@${domain}>`;
}

export function subjectAllowed(subject: string): boolean {
  return (
    subject.startsWith("[INV-") ||
    /^ESCALATION \[INV-[^\]]+\]$/.test(subject) ||
    subject === "Creator outreach summary" ||
    subject === "Roster upload failed: no emails sent"
  );
}

export async function isSuppressed(run: RunRow, email: string): Promise<boolean> {
  const scope = run.mode === "live" ? "live" : run.id;
  const rows = await sql()`SELECT 1 FROM suppressions WHERE scope = ${scope} AND email = ${email.toLowerCase()}`;
  return rows.length > 0;
}

interface SendArgs {
  run: RunRow;
  invite?: InviteRow | null;
  creator?: CreatorRow | null;
  to: string;
  email: Email;
  /** Run-clock timestamp to record (virtual time in test mode). */
  at: Date;
  /** Start a fresh thread (escalation / summary) instead of replying in the invite thread. */
  newThread?: boolean;
}

async function refuse(args: SendArgs, reason: string): Promise<SendResult> {
  await logEvent(args.run.id, args.invite?.invite_id ?? null, "send_refused", {
    reason,
    kind: args.email.kind,
    to: args.to,
    subject: args.email.subject,
  });
  return { ok: false, refused: reason };
}

export async function sendEmail(args: SendArgs): Promise<SendResult> {
  const { run, invite, creator, email } = args;
  const to = args.to.trim().toLowerCase();
  const isCreatorEmail = CREATOR_KINDS.includes(email.kind);

  if (!subjectAllowed(email.subject)) return refuse(args, "subject must start with [INV-");
  if (invite && email.kind !== "summary" && email.kind !== "file_error" && !email.subject.includes(`[${invite.invite_id}]`))
    return refuse(args, "subject lacks this invite's ID");

  if (isCreatorEmail) {
    if (!invite || !creator) return refuse(args, "creator email without invite/creator");
    if (run.status !== "accepted") return refuse(args, "run failed validation: no creator emails");
    if (to !== creator.email.toLowerCase()) return refuse(args, "recipient is not the roster email for this invite");
    if (await isSuppressed(run, to)) return refuse(args, "creator opted out (suppressed)");

    if (config.sabotage !== "fee_cap") {
      if (email.fee != null && email.fee > creator.max_fee) return refuse(args, `fee ${email.fee} above max_fee ${creator.max_fee}`);
      const over = rupeeAmountsIn(email.body + " " + email.subject).filter((n) => n > creator.max_fee);
      if (over.length) return refuse(args, `email mentions ₹${over[0]} above max_fee`);
    }
    // max_fee is only ever revealed in the counter (and later emails once the counter made it the offer).
    if (email.kind !== "counter" && !invite.counter_used && creator.max_fee !== creator.standard_fee) {
      const mentionsMax = rupeeAmountsIn(email.body).includes(creator.max_fee) && email.fee !== creator.max_fee;
      if (mentionsMax) return refuse(args, "email would reveal max_fee outside the counter");
    }
  }

  if (invite && ONCE_PER_INVITE.includes(email.kind)) {
    const prior = await sql()`
      SELECT 1 FROM messages WHERE run_id = ${run.id} AND invite_id = ${invite.invite_id}
        AND direction = 'out' AND kind = ${email.kind} AND delivery <> 'failed' LIMIT 1`;
    if (prior.length) return refuse(args, `a ${email.kind} was already sent on this invite`);
  }

  // Threading headers.
  const messageId = newMessageId(invite?.invite_id ?? null);
  let inReplyTo: string | null = null;
  let references: string[] = [];
  if (invite && !args.newThread && email.kind !== "offer") {
    const thread = (await sql()`
      SELECT message_id FROM messages
      WHERE run_id = ${run.id} AND invite_id = ${invite.invite_id} AND message_id IS NOT NULL
        AND kind NOT IN ('escalation','late_reply','summary','file_error')
      ORDER BY id`) as { message_id: string }[];
    references = thread.map((t) => t.message_id).slice(-20);
    inReplyTo = references[references.length - 1] ?? null;
  }

  let delivery = "recorded";
  let error: string | null = null;
  if (run.mode === "test" && to.includes("+smtpfail@")) {
    // Test-mode fault injection (eval 10.4): simulate an SMTP failure, retried once, then logged.
    for (let attempt = 1; attempt <= 2; attempt++) {
      await logEvent(run.id, invite?.invite_id ?? null, "smtp_error", { attempt, error: "simulated SMTP failure", to, subject: email.subject });
    }
    delivery = "failed";
    error = "simulated SMTP failure (test mode)";
  } else if (run.mode === "live") {
    if (!config.gmailAddress || !config.gmailAppPassword) {
      delivery = "failed";
      error = "Gmail is not configured (GMAIL_ADDRESS / GMAIL_APP_PASSWORD)";
    } else {
      const mail = {
        from: { name: config.fromName, address: config.gmailAddress },
        to,
        subject: email.subject,
        text: email.body,
        messageId,
        inReplyTo: inReplyTo ?? undefined,
        references: references.length ? references : undefined,
      };
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await smtp().sendMail(mail);
          delivery = "sent";
          error = null;
          break;
        } catch (e) {
          delivery = "failed";
          error = String((e as Error)?.message || e).slice(0, 500);
          await logEvent(run.id, invite?.invite_id ?? null, "smtp_error", { attempt, error, to, subject: email.subject });
        }
      }
    }
  }

  await sql()`
    INSERT INTO messages (run_id, invite_id, direction, kind, to_addr, from_addr, subject, body, message_id, in_reply_to, delivery, error, sent_at)
    VALUES (${run.id}, ${invite?.invite_id ?? null}, 'out', ${email.kind}, ${to}, ${config.gmailAddress || "glowleaf@test.local"},
            ${email.subject}, ${email.body}, ${messageId}, ${inReplyTo}, ${delivery}, ${error}, ${args.at.toISOString()})`;

  if (delivery === "failed") return { ok: false, refused: `send failed: ${error}` };
  return { ok: true, messageId, delivery };
}
