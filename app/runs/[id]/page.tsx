"use client";
import { use, useCallback, useEffect, useState } from "react";

interface Invite {
  invite_id: string;
  creator_id: string;
  status: string;
  fee: number | null;
  offer: number;
  counter_used: boolean;
  clarification_used: boolean;
  reminder_sent: boolean;
  manager_email: string;
  campaign: string;
}
interface Mail {
  invite_id: string | null;
  to?: string;
  from?: string;
  subject: string;
  body: string;
  kind: string;
  sent_at?: string;
  received_at?: string;
  delivery?: string;
  error?: string | null;
}
interface RunView {
  run_id: string;
  mode: "live" | "test";
  status: string;
  file_name: string;
  clock: string;
  clock_offset_min: number;
  errors: string[];
  warnings: string[];
  invites: Invite[];
  emails: Mail[];
  inbound: Mail[];
  summary: string[] | null;
  summaries: { manager_email: string; lines: string[]; sent_at: string }[];
  poll: { ok?: boolean; error?: string; skipped?: string; handled?: number } | null;
  error?: string;
}

const ist = (s?: string) => (s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "");
const yn = (b: boolean) => (b ? "✓" : "–");

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [run, setRun] = useState<RunView | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string>("");
  const [simInvite, setSimInvite] = useState("");
  const [simBody, setSimBody] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/runs/${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json();
      setRun(j);
      if (!simInvite && j.invites?.length) setSimInvite(j.invites[0].invite_id);
    } catch (e) {
      setMsg("Could not load run: " + String(e));
    } finally {
      setLoading(false);
    }
  }, [id, simInvite]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function simulate() {
    if (!simInvite || !simBody.trim()) return;
    setMsg("Processing simulated reply…");
    const r = await fetch(`/api/runs/${id}/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ invite_id: simInvite, body: simBody }),
    });
    const j = await r.json();
    setMsg(j.error ? "Error: " + j.error : `${j.invite_id}: read as ${j.intent ?? "-"} → ${j.action ?? "-"} → ${j.status ?? "-"}${j.fee ? " (₹" + j.fee + ")" : ""}`);
    setSimBody("");
    load();
  }

  async function fastForward() {
    setMsg("Fast-forwarding 30 minutes…");
    const r = await fetch(`/api/runs/${id}/fast-forward`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ minutes: 30 }),
    });
    const j = await r.json();
    setMsg(j.error ? "Error: " + j.error : "Clock moved forward 30 minutes; timers ran.");
    load();
  }

  if (!run) return <p>{loading ? "Loading…" : msg || "Loading…"}</p>;
  if (run.error) return <ul className="errors"><li>{run.error}</li></ul>;

  const thread = (inv: string) =>
    [
      ...run.emails.filter((e) => e.invite_id === inv).map((e) => ({ ...e, dir: "out" as const, t: e.sent_at })),
      ...run.inbound.filter((e) => e.invite_id === inv).map((e) => ({ ...e, dir: "in" as const, t: e.received_at })),
    ].sort((a, b) => String(a.t).localeCompare(String(b.t)) || (a.dir === b.dir ? 0 : a.dir === "in" ? -1 : 1));

  const managerMail = run.emails.filter((e) => ["summary", "file_error"].includes(e.kind) || (!e.invite_id && e.kind !== "offer"));

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>
          Run {run.run_id}{" "}
          <span className={"pill " + run.mode}>{run.mode === "test" ? "TEST MODE" : "LIVE"}</span>{" "}
          <span className={"pill " + run.status}>{run.status.replace("_", " ")}</span>
        </h1>
        <div className="row">
          <button className="btn secondary" onClick={load} disabled={loading}>
            {loading ? "Checking…" : "Check inbox now"}
          </button>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: -8 }}>
        File: {run.file_name} · Run clock: {ist(run.clock)}
        {run.clock_offset_min ? ` (+${run.clock_offset_min} min simulated)` : ""}
        {run.poll?.error ? ` · Inbox check failed: ${run.poll.error}` : run.poll?.skipped ? ` · Inbox: ${run.poll.skipped}` : ""}
      </p>
      {msg && <p className="small"><b>{msg}</b></p>}

      {run.errors.length > 0 && (
        <>
          <p><b>The roster was rejected. No creators were contacted.</b></p>
          <ul className="errors">{run.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </>
      )}
      {run.warnings.length > 0 && <ul className="warnings">{run.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul>}

      {run.invites.length > 0 && (
        <div className="card tablewrap">
          <table>
            <thead>
              <tr><th>Invite</th><th>Creator</th><th>Status</th><th>Fee</th><th>Offer</th><th>Counter</th><th>Clarify</th><th>Reminder</th><th></th></tr>
            </thead>
            <tbody>
              {run.invites.map((i) => (
                <tr key={i.invite_id}>
                  <td><b>{i.invite_id}</b></td>
                  <td>{i.creator_id}</td>
                  <td><span className={"pill " + i.status}>{i.status}</span></td>
                  <td>{i.fee != null ? "₹" + i.fee.toLocaleString("en-IN") : "-"}</td>
                  <td>₹{i.offer.toLocaleString("en-IN")}</td>
                  <td>{yn(i.counter_used)}</td>
                  <td>{yn(i.clarification_used)}</td>
                  <td>{yn(i.reminder_sent)}</td>
                  <td><button className="btn secondary small" onClick={() => setOpen(open === i.invite_id ? null : i.invite_id)}>{open === i.invite_id ? "Hide thread" : "Thread"}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Thread {open}</h2>
          {thread(open).map((m, k) => (
            <div key={k} className={"mail " + m.dir}>
              <div className="meta">
                {m.dir === "out" ? `→ ${m.to}` : `← ${m.from}`} · {m.kind} · {ist(m.t)}
                {m.delivery && m.dir === "out" ? ` · ${m.delivery}` : ""}{m.error ? ` · ${m.error}` : ""}
              </div>
              <div className="subj">{m.subject}</div>
              <pre>{m.body}</pre>
            </div>
          ))}
        </div>
      )}

      {run.mode === "test" && run.status !== "rejected" && (
        <div className="card demo">
          <h2>DEMO — simulated creator reply</h2>
          <p className="small" style={{ marginTop: 0 }}>Test mode only. The reply goes through the same handler as real email. Nothing is actually sent.</p>
          <div className="row" style={{ marginBottom: 8 }}>
            <label>Invite{" "}
              <select value={simInvite} onChange={(e) => setSimInvite(e.target.value)}>
                {run.invites.map((i) => <option key={i.invite_id} value={i.invite_id}>{i.invite_id} ({i.creator_id}, {i.status})</option>)}
              </select>
            </label>
          </div>
          <textarea placeholder='e.g. "Can you do 12k?"' value={simBody} onChange={(e) => setSimBody(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" onClick={simulate} disabled={!simBody.trim()}>Send simulated reply</button>
            <button className="btn secondary" onClick={fastForward}>Fast-forward 30 min</button>
          </div>
        </div>
      )}

      <h2>Summary</h2>
      <div className="summary">
        {run.summaries.length ? (
          run.summaries.map((s) => (
            <div key={s.manager_email} style={{ marginBottom: 8 }}>
              <div className="small muted">To {s.manager_email} · subject “Creator outreach summary” · {ist(s.sent_at)}</div>
              <pre>{s.lines.join("\n")}</pre>
            </div>
          ))
        ) : (
          <span className="muted">Not sent yet: waiting until every invitation is final.</span>
        )}
      </div>

      <h2>Emails to the manager</h2>
      <div className="card">
        {run.emails.filter((e) => ["escalation", "late_reply", "summary", "file_error"].includes(e.kind)).length === 0 && managerMail.length === 0 ? (
          <span className="muted">None yet.</span>
        ) : (
          run.emails
            .filter((e) => ["escalation", "late_reply", "summary", "file_error"].includes(e.kind))
            .map((m, k) => (
              <div key={k} className="mail out">
                <div className="meta">→ {m.to} · {m.kind} · {ist(m.sent_at)} · {m.delivery}</div>
                <div className="subj">{m.subject}</div>
                <details><summary className="small">Body</summary><pre>{m.body}</pre></details>
              </div>
            ))
        )}
      </div>
    </>
  );
}
