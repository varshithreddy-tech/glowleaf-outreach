import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { config } from "./config";

let _sql: NeonQueryFunction<false, false> | null = null;

export function sql() {
  if (!_sql) {
    if (!config.databaseUrl) throw new Error("DATABASE_URL is not set");
    _sql = neon(config.databaseUrl);
  }
  return _sql;
}

export interface RunRow {
  id: string;
  mode: "live" | "test";
  status: "accepted" | "rejected";
  file_name: string | null;
  file_hash: string | null;
  errors: string[];
  warnings: string[];
  clock_offset_min: number;
  created_at: string;
  completed_at: string | null;
}

export interface CreatorRow {
  run_id: string;
  creator_id: string;
  name: string;
  email: string;
  niche: string | null;
  standard_fee: number;
  max_fee: number;
}

export interface InviteRow {
  run_id: string;
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  position: number;
  status: string;
  fee: number | null;
  offer: number;
  counter_used: boolean;
  clarification_used: boolean;
  reminder_sent: boolean;
  creator_replied: boolean;
  last_outbound_at: string | null;
  final_at: string | null;
}

export interface MessageRow {
  id: number;
  run_id: string;
  invite_id: string | null;
  direction: "out" | "in";
  kind: string;
  to_addr: string | null;
  from_addr: string | null;
  subject: string | null;
  body: string | null;
  message_id: string | null;
  in_reply_to: string | null;
  delivery: string;
  error: string | null;
  sent_at: string;
}

export async function getRun(id: string): Promise<RunRow | null> {
  const rows = (await sql()`SELECT * FROM runs WHERE id = ${id}`) as RunRow[];
  return rows[0] ?? null;
}

/** The run's clock: real time plus the per-run offset used by /api/test/tick. */
export function runNow(run: Pick<RunRow, "clock_offset_min">): Date {
  return new Date(Date.now() + Number(run.clock_offset_min || 0) * 60_000);
}

export async function logEvent(runId: string | null, inviteId: string | null, event: string, detail: unknown = {}) {
  try {
    await sql()`INSERT INTO event_log (run_id, invite_id, event, detail) VALUES (${runId}, ${inviteId}, ${event}, ${JSON.stringify(detail)}::jsonb)`;
  } catch (e) {
    console.error("logEvent failed", event, e);
  }
}

/** Short-lived named lock. Returns true if acquired. */
export async function tryLock(name: string, seconds: number): Promise<boolean> {
  const rows = await sql()`
    INSERT INTO locks (name, lock_until) VALUES (${name}, now() + make_interval(secs => ${seconds}))
    ON CONFLICT (name) DO UPDATE SET lock_until = EXCLUDED.lock_until
      WHERE locks.lock_until < now()
    RETURNING name`;
  return rows.length > 0;
}

export async function unlock(name: string) {
  await sql()`DELETE FROM locks WHERE name = ${name}`;
}

/** Acquire a lock, waiting up to waitMs. */
export async function withLock<T>(name: string, seconds: number, waitMs: number, fn: () => Promise<T>): Promise<T | { locked: true }> {
  const start = Date.now();
  while (!(await tryLock(name, seconds))) {
    if (Date.now() - start > waitMs) return { locked: true };
    await new Promise((r) => setTimeout(r, 250));
  }
  try {
    return await fn();
  } finally {
    await unlock(name).catch(() => {});
  }
}
