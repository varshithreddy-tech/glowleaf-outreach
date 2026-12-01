// Aggregates for the dashboard. Runs uploaded by the eval harness (source = 'eval') are excluded.
import { sql } from "./db";

export type ModeFilter = "all" | "live" | "test";

const n = (v: unknown) => Number(v ?? 0);

export async function dashboardData(mode: ModeFilter) {
  const [totalsRows, runCounts, daily, campaigns, activity] = await Promise.all([
    sql()`
      WITH r AS (
        SELECT id FROM runs WHERE source <> 'eval' AND status = 'accepted' AND (${mode} = 'all' OR mode = ${mode})
      ), i AS (
        SELECT i.*, c.standard_fee, c.max_fee, lower(c.email) AS email
        FROM invites i JOIN r ON r.id = i.run_id
        JOIN creators c ON c.run_id = i.run_id AND c.creator_id = i.creator_id
      )
      SELECT
        count(*) AS invites,
        count(DISTINCT email) AS creators,
        count(*) FILTER (WHERE status = 'CONFIRMED') AS confirmed,
        count(*) FILTER (WHERE status = 'DECLINED') AS declined,
        count(*) FILTER (WHERE status = 'NO_RESPONSE') AS no_response,
        count(*) FILTER (WHERE status = 'ESCALATED') AS escalated,
        count(*) FILTER (WHERE status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')) AS in_progress,
        count(*) FILTER (WHERE creator_replied) AS replied,
        count(*) FILTER (WHERE counter_used OR clarification_used) AS negotiated,
        count(*) FILTER (WHERE counter_used) AS countered,
        count(*) FILTER (WHERE reminder_sent) AS reminded,
        coalesce(sum(fee) FILTER (WHERE status = 'CONFIRMED'), 0) AS spend,
        coalesce(sum(standard_fee) FILTER (WHERE status = 'CONFIRMED'), 0) AS std_of_confirmed,
        coalesce(sum(max_fee) FILTER (WHERE status = 'CONFIRMED'), 0) AS max_of_confirmed
      FROM i`,
    sql()`
      SELECT
        count(*) FILTER (WHERE status = 'accepted') AS accepted,
        count(*) FILTER (WHERE status = 'rejected') AS rejected,
        count(*) FILTER (WHERE status = 'accepted' AND completed_at IS NOT NULL) AS completed
      FROM runs WHERE source <> 'eval' AND (${mode} = 'all' OR mode = ${mode})`,
    sql()`
      WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'Asia/Kolkata')::date - 13, (now() AT TIME ZONE 'Asia/Kolkata')::date, interval '1 day')::date AS day
      ), m AS (
        SELECT (m.real_at AT TIME ZONE 'Asia/Kolkata')::date AS day, m.direction, m.kind
        FROM messages m JOIN runs r ON r.id = m.run_id
        WHERE r.source <> 'eval' AND (${mode} = 'all' OR r.mode = ${mode})
          AND m.real_at > now() - interval '15 days'
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
        count(m.*) FILTER (WHERE m.direction = 'out') AS sent,
        count(m.*) FILTER (WHERE m.direction = 'in' AND m.kind = 'reply') AS replies
      FROM days d LEFT JOIN m ON m.day = d.day
      GROUP BY d.day ORDER BY d.day`,
    sql()`
      SELECT r.id AS run_id, r.mode, r.status AS run_status, r.file_name, r.created_at, r.completed_at,
        count(i.*) AS invites,
        count(i.*) FILTER (WHERE i.status = 'CONFIRMED') AS confirmed,
        count(i.*) FILTER (WHERE i.status = 'DECLINED') AS declined,
        count(i.*) FILTER (WHERE i.status = 'NO_RESPONSE') AS no_response,
        count(i.*) FILTER (WHERE i.status = 'ESCALATED') AS escalated,
        count(i.*) FILTER (WHERE i.status IS NOT NULL AND i.status NOT IN ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')) AS in_progress,
        coalesce(sum(i.fee) FILTER (WHERE i.status = 'CONFIRMED'), 0) AS spend,
        min(i.campaign) AS campaign
      FROM runs r LEFT JOIN invites i ON i.run_id = r.id
      WHERE r.source <> 'eval' AND (${mode} = 'all' OR r.mode = ${mode})
      GROUP BY r.id ORDER BY r.created_at DESC LIMIT 25`,
    sql()`
      SELECT m.real_at, m.run_id, m.invite_id, m.direction, m.kind, m.subject, m.to_addr, m.from_addr, r.mode
      FROM messages m JOIN runs r ON r.id = m.run_id
      WHERE r.source <> 'eval' AND (${mode} = 'all' OR r.mode = ${mode})
      ORDER BY m.real_at DESC, m.id DESC LIMIT 15`,
  ]);

  const t = totalsRows[0] as Record<string, unknown>;
  const rc = runCounts[0] as Record<string, unknown>;
  const totals = {
    campaigns: n(rc.accepted),
    campaigns_completed: n(rc.completed),
    uploads_rejected: n(rc.rejected),
    invites: n(t.invites),
    creators: n(t.creators),
    confirmed: n(t.confirmed),
    declined: n(t.declined),
    no_response: n(t.no_response),
    escalated: n(t.escalated),
    in_progress: n(t.in_progress),
    replied: n(t.replied),
    negotiated: n(t.negotiated),
    countered: n(t.countered),
    reminded: n(t.reminded),
    spend: n(t.spend),
    std_of_confirmed: n(t.std_of_confirmed),
    max_of_confirmed: n(t.max_of_confirmed),
  };
  return {
    mode,
    totals,
    funnel: [
      { stage: "Invited", value: totals.invites },
      { stage: "Replied", value: totals.replied },
      { stage: "Negotiated", value: totals.negotiated },
      { stage: "Confirmed", value: totals.confirmed },
    ],
    outcomes: [
      { key: "CONFIRMED", label: "Confirmed", value: totals.confirmed },
      { key: "IN_PROGRESS", label: "In progress", value: totals.in_progress },
      { key: "ESCALATED", label: "Escalated", value: totals.escalated },
      { key: "DECLINED", label: "Declined", value: totals.declined },
      { key: "NO_RESPONSE", label: "No response", value: totals.no_response },
    ],
    daily: (daily as Record<string, unknown>[]).map((d) => ({ day: String(d.day), sent: n(d.sent), replies: n(d.replies) })),
    campaigns: (campaigns as Record<string, unknown>[]).map((c) => ({
      run_id: String(c.run_id),
      mode: String(c.mode),
      run_status: String(c.run_status),
      file_name: String(c.file_name ?? ""),
      campaign: c.campaign ? String(c.campaign) : null,
      created_at: String(c.created_at),
      completed_at: c.completed_at ? String(c.completed_at) : null,
      invites: n(c.invites),
      confirmed: n(c.confirmed),
      declined: n(c.declined),
      no_response: n(c.no_response),
      escalated: n(c.escalated),
      in_progress: n(c.in_progress),
      spend: n(c.spend),
    })),
    activity: (activity as Record<string, unknown>[]).map((a) => ({
      at: String(a.real_at),
      run_id: String(a.run_id),
      invite_id: a.invite_id ? String(a.invite_id) : null,
      direction: String(a.direction),
      kind: String(a.kind),
      subject: String(a.subject ?? ""),
      who: String((a.direction === "out" ? a.to_addr : a.from_addr) ?? ""),
      mode: String(a.mode),
    })),
  };
}
