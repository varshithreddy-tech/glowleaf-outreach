// Invite-level lists for each step of the outreach process (left navigator pages).
import { sql } from "./db";
import type { ModeFilter } from "./dashboard";
import { cleanReply } from "./reply-clean";

export const STAGES = ["offers", "replies", "escalations", "followups", "deals"] as const;
export type Stage = (typeof STAGES)[number];

export async function stageInvites(stage: Stage, mode: ModeFilter) {
  const rows = (await sql()`
    SELECT i.run_id, i.invite_id, i.status, i.fee, i.offer, i.counter_used, i.clarification_used, i.reminder_sent,
      i.creator_replied, i.campaign, i.deliverables, i.post_deadline, i.manager_email,
      c.creator_id, c.name, c.email, c.standard_fee, c.max_fee, r.mode, r.file_name, r.created_at AS run_created_at,
      (SELECT m.body FROM messages m WHERE m.run_id = i.run_id AND m.invite_id = i.invite_id AND m.direction = 'in' AND m.kind = 'reply' ORDER BY m.id DESC LIMIT 1) AS last_reply,
      (SELECT m.kind FROM messages m WHERE m.run_id = i.run_id AND m.invite_id = i.invite_id AND m.direction = 'out' ORDER BY m.id DESC LIMIT 1) AS last_out_kind,
      (SELECT m.delivery FROM messages m WHERE m.run_id = i.run_id AND m.invite_id = i.invite_id AND m.kind = 'offer' ORDER BY m.id LIMIT 1) AS offer_delivery,
      (SELECT m.subject FROM messages m WHERE m.run_id = i.run_id AND m.invite_id = i.invite_id AND m.kind = 'escalation' ORDER BY m.id LIMIT 1) AS escalation_subject,
      (SELECT max(m.real_at) FROM messages m WHERE m.run_id = i.run_id AND m.invite_id = i.invite_id) AS last_activity
    FROM invites i
    JOIN runs r ON r.id = i.run_id
    JOIN creators c ON c.run_id = i.run_id AND c.creator_id = i.creator_id
    WHERE r.source <> 'eval' AND (${mode} = 'all' OR r.mode = ${mode})
      AND (
        ${stage} = 'offers'
        OR (${stage} = 'replies' AND i.creator_replied)
        OR (${stage} = 'escalations' AND i.status = 'ESCALATED')
        OR (${stage} = 'followups' AND (i.reminder_sent OR i.status IN ('OFFER_SENT','COUNTER_SENT','CLARIFY_SENT','REMINDER_SENT','NO_RESPONSE')))
        OR (${stage} = 'deals' AND i.status = 'CONFIRMED')
      )
    ORDER BY last_activity DESC NULLS LAST, i.run_id, i.position
    LIMIT 300`) as Record<string, unknown>[];
  return rows.map((r) => ({
    run_id: String(r.run_id),
    invite_id: String(r.invite_id),
    status: String(r.status),
    fee: r.fee == null ? null : Number(r.fee),
    offer: Number(r.offer),
    counter_used: !!r.counter_used,
    clarification_used: !!r.clarification_used,
    reminder_sent: !!r.reminder_sent,
    creator_replied: !!r.creator_replied,
    campaign: String(r.campaign ?? ""),
    deliverables: String(r.deliverables ?? ""),
    post_deadline: String(r.post_deadline ?? ""),
    manager_email: String(r.manager_email ?? ""),
    creator_id: String(r.creator_id),
    name: String(r.name),
    email: String(r.email),
    standard_fee: Number(r.standard_fee),
    max_fee: Number(r.max_fee),
    mode: String(r.mode),
    file_name: String(r.file_name ?? ""),
    last_reply: r.last_reply ? (cleanReply(String(r.last_reply)) || String(r.last_reply)).slice(0, 400) : null,
    last_out_kind: r.last_out_kind ? String(r.last_out_kind) : null,
    offer_delivery: r.offer_delivery ? String(r.offer_delivery) : null,
    last_activity: r.last_activity ? String(r.last_activity) : null,
  }));
}
