"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { useApp } from "../../components/shell";
import { Icon } from "../../components/icons";
import { StatusPill, ModePill, OutcomeProgress, inr, ist, Empty } from "../../components/ui";
import { ACTION_LABEL } from "../../components/invites";

interface Invite {
  invite_id: string; creator_id: string; status: string; fee: number | null; offer: number;
  counter_used: boolean; clarification_used: boolean; reminder_sent: boolean; manager_email: string; campaign: string;
  deliverables?: string; post_deadline?: string; creator_name?: string | null; creator_email?: string | null; standard_fee?: number | null; max_fee?: number | null;
}
interface Mail { invite_id: string | null; to?: string; from?: string; subject: string; body: string; kind: string; sent_at?: string; received_at?: string; delivery?: string; error?: string | null }
interface RunView {
  run_id: string; mode: "live" | "test"; status: string; file_name: string; created_at: string; clock: string; clock_offset_min: number;
  errors: string[]; warnings: string[]; invites: Invite[]; emails: Mail[]; inbound: Mail[];
  summary: string[] | null; summaries: { manager_email: string; lines: string[]; sent_at: string }[];
  poll: { ok?: boolean; error?: string; skipped?: string; handled?: number } | null; error?: string;
}

type Tab = "overview" | "creators" | "threads" | "manager" | "summary" | "simulate";
const FINAL = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];
const MANAGER_KINDS = ["escalation", "late_reply", "summary", "file_error"];

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { refresh: refreshDash } = useApp();
  const [run, setRun] = useState<RunView | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const [sel, setSel] = useState<string>("");
  const [simBody, setSimBody] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/runs/${encodeURIComponent(id)}`, { cache: "no-store" });
      const j = await r.json();
      setRun(j);
      setSel((s) => s || j.invites?.[0]?.invite_id || "");
    } catch (e) {
      setMsg("Could not load this campaign: " + String(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    // Deep links: ?invite=INV-001 opens that conversation, ?tab=summary opens a tab.
    try {
      const q = new URLSearchParams(window.location.search);
      const inv = q.get("invite");
      const t = q.get("tab") as Tab | null;
      if (inv) { setSel(inv); setTab("threads"); }
      else if (t) setTab(t);
    } catch {}
    load();
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  async function simulate() {
    if (!sel || !simBody.trim()) return;
    setBusy(true);
    setMsg("Reading the reply…");
    try {
      const r = await fetch(`/api/runs/${id}/simulate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invite_id: sel, body: simBody }) });
      const j = await r.json();
      setMsg(j.error ? "Error: " + j.error : `${j.invite_id}: read as ${j.intent ?? "-"} → ${ACTION_LABEL[(j.action ?? "").toLowerCase()] ?? j.action ?? "-"} → ${j.status ?? "-"}${j.fee ? " (" + inr(j.fee) + ")" : ""}`);
      setSimBody("");
      await load();
      refreshDash();
    } finally {
      setBusy(false);
    }
  }

  async function fastForward() {
    setBusy(true);
    setMsg("Moving the clock forward 30 minutes…");
    try {
      const r = await fetch(`/api/runs/${id}/fast-forward`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ minutes: 30 }) });
      const j = await r.json();
      setMsg(j.error ? "Error: " + j.error : "Clock moved forward 30 minutes; reminders and closes ran.");
      await load();
      refreshDash();
    } finally {
      setBusy(false);
    }
  }

  if (!run) return <div className="card"><div className="empty">{msg || "Loading campaign…"}</div></div>;
  if (run.error) return <div className="card"><Empty title="Campaign not found">{run.error} <Link href="/campaigns">Back to campaigns</Link></Empty></div>;

  const inv = run.invites;
  const count = (s: string) => inv.filter((i) => i.status === s).length;
  const c = {
    invites: inv.length, confirmed: count("CONFIRMED"), escalated: count("ESCALATED"), declined: count("DECLINED"), no_response: count("NO_RESPONSE"),
    in_progress: inv.filter((i) => !FINAL.includes(i.status)).length,
  };
  const spend = inv.filter((i) => i.status === "CONFIRMED").reduce((a, i) => a + (i.fee ?? 0), 0);
  const maxBudget = inv.reduce((a, i) => a + (i.max_fee ?? 0), 0);
  const managerMail = run.emails.filter((e) => MANAGER_KINDS.includes(e.kind));
  const thread = (iv: string) =>
    [
      ...run.emails.filter((e) => e.invite_id === iv && !MANAGER_KINDS.includes(e.kind)).map((e) => ({ ...e, dir: "out" as const, t: e.sent_at })),
      ...run.inbound.filter((e) => e.invite_id === iv).map((e) => ({ ...e, dir: "in" as const, t: e.received_at })),
    ].sort((a, b) => String(a.t).localeCompare(String(b.t)) || (a.dir === b.dir ? 0 : a.dir === "in" ? -1 : 1));
  const selInv = inv.find((i) => i.invite_id === sel);
  const tabs: [Tab, string, number | null][] = [
    ["overview", "Overview", null],
    ["creators", "Creators", inv.length],
    ["threads", "Conversations", null],
    ["manager", "Manager emails", managerMail.length],
    ["summary", "Summary", run.summaries.length ? run.summaries.length : null],
    ...(run.mode === "test" && run.status !== "rejected" ? ([["simulate", "Simulate replies", null]] as [Tab, string, null][]) : []),
  ];
  const openThread = (iv: string) => { setSel(iv); setTab("threads"); };

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head" style={{ flexWrap: "wrap" }}>
          <div>
            <div className="small muted"><Link href="/campaigns"><Icon name="back" size={13} /> All campaigns</Link></div>
            <h3 style={{ fontSize: 18, marginTop: 6 }}>{inv[0]?.campaign || (run.status === "rejected" ? "Rejected upload" : run.file_name)}</h3>
            <div className="sub" style={{ marginBottom: 0 }}>
              {run.file_name} · {run.run_id} · uploaded {ist(run.created_at)}
              {run.clock_offset_min ? ` · run clock +${run.clock_offset_min} min (simulated)` : ""}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <ModePill mode={run.mode} />
            <span className={`pill ${run.status === "complete" ? "t-mint" : run.status === "rejected" ? "t-rose" : "t-sky"}`}>{run.status.replace("_", " ")}</span>
            <button className="btn ghost sm" onClick={load} disabled={loading}><Icon name="inbox" size={14} /> {loading ? "Checking…" : "Check inbox now"}</button>
          </div>
        </div>
        {run.poll?.error && <div className="warnings small">Inbox check failed: {run.poll.error}</div>}
        {msg && <div className="notice small"><b>{msg}</b></div>}
      </div>

      {run.errors.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ color: "var(--rose-ink)" }}>The roster was rejected. No creators were contacted.</h3>
          <ul className="errors">{run.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          <Link href="/" className="btn sm"><Icon name="upload" size={14} /> Upload a fixed file</Link>
        </div>
      )}
      {run.warnings.length > 0 && <ul className="warnings">{run.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul>}

      {run.status !== "rejected" && (
        <>
          <div className="tabs" role="tablist">
            {tabs.map(([k, label, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                {label}{n != null ? ` (${n})` : ""}
              </button>
            ))}
          </div>

          {tab === "overview" && (
            <>
              <div className="grid g4" style={{ marginBottom: 16 }}>
                <button className="card kpi" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setTab("creators")}><div className="small muted">Creators invited</div><div className="k-value">{c.invites}</div><div className="k-foot">Open creator list →</div></button>
                <button className="card kpi" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setTab("creators")}><div className="small muted">Confirmed</div><div className="k-value">{c.confirmed}</div><div className="k-foot">{c.in_progress} still in progress</div></button>
                <button className="card kpi" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setTab("manager")}><div className="small muted">Escalated to manager</div><div className="k-value">{c.escalated}</div><div className="k-foot">Open manager emails →</div></button>
                <button className="card kpi" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setTab("summary")}><div className="small muted">Committed spend</div><div className="k-value">{inr(spend)}</div><div className="k-foot">of {inr(maxBudget)} approved max</div></button>
              </div>
              <div className="card" style={{ marginBottom: 16 }}>
                <h3>Progress</h3>
                <div className="sub">{c.invites - c.in_progress} of {c.invites} invitations are final{run.summaries.length ? " · summary sent" : " · summary goes out when all are final"}.</div>
                <OutcomeProgress c={c} />
                <div className="legend">
                  <span><i style={{ background: "var(--c-confirmed)" }} />Confirmed {c.confirmed}</span>
                  <span><i style={{ background: "var(--c-progress)" }} />In progress {c.in_progress}</span>
                  <span><i style={{ background: "var(--c-escalated)" }} />Escalated {c.escalated}</span>
                  <span><i style={{ background: "var(--c-declined)" }} />Declined {c.declined}</span>
                  <span><i style={{ background: "var(--c-noresp)" }} />No response {c.no_response}</span>
                </div>
              </div>
              <div className="grid g3">
                {inv.map((i) => (
                  <button key={i.invite_id} className="card kpi" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => openThread(i.invite_id)}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b>{i.invite_id}</b><StatusPill status={i.status} /></div>
                    <div style={{ marginTop: 6 }}>{i.creator_name ?? i.creator_id}</div>
                    <div className="small muted">{i.creator_email}</div>
                    <div className="small" style={{ marginTop: 8, color: "var(--ink-2)" }}>
                      {i.status === "CONFIRMED" ? <>Agreed <b>{inr(i.fee)}</b></> : <>On the table <b>{inr(i.offer)}</b></>} · std {inr(i.standard_fee)} / max {inr(i.max_fee)}
                    </div>
                    <div className="k-foot">Open conversation →</div>
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "creators" && (
            <div className="tablewrap">
              <table>
                <thead><tr><th>Invite</th><th>Creator</th><th>Status</th><th className="num">Agreed fee</th><th className="num">On the table</th><th className="num">Std / max</th><th>Counter</th><th>Clarify</th><th>Reminder</th><th /></tr></thead>
                <tbody>
                  {inv.map((i) => (
                    <tr key={i.invite_id} className="click" onClick={() => openThread(i.invite_id)}>
                      <td><b>{i.invite_id}</b></td>
                      <td>{i.creator_name ?? i.creator_id}<div className="small muted">{i.creator_email}</div></td>
                      <td><StatusPill status={i.status} showCode /></td>
                      <td className="num"><b>{i.fee != null ? inr(i.fee) : "-"}</b></td>
                      <td className="num">{inr(i.offer)}</td>
                      <td className="num small">{inr(i.standard_fee)} / {inr(i.max_fee)}</td>
                      <td>{i.counter_used ? "Used" : "–"}</td>
                      <td>{i.clarification_used ? "Used" : "–"}</td>
                      <td>{i.reminder_sent ? "Sent" : "–"}</td>
                      <td><span className="btn ghost sm"><Icon name="mail" size={13} /> Thread</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "threads" && (
            <div className="grid" style={{ gridTemplateColumns: "minmax(200px, 260px) 1fr", alignItems: "start" }}>
              <div className="card" style={{ padding: 8 }}>
                {inv.map((i) => (
                  <button key={i.invite_id} onClick={() => setSel(i.invite_id)}
                    style={{ display: "block", width: "100%", textAlign: "left", border: 0, borderRadius: 10, padding: "10px 12px", cursor: "pointer", background: sel === i.invite_id ? "var(--primary-soft)" : "transparent", color: "var(--ink)" }}>
                    <b>{i.invite_id}</b> · {i.creator_name ?? i.creator_id}
                    <div style={{ marginTop: 4 }}><StatusPill status={i.status} /></div>
                  </button>
                ))}
              </div>
              <div className="card">
                {selInv ? (
                  <>
                    <div className="card-head">
                      <div>
                        <h3>{selInv.invite_id} · {selInv.creator_name}</h3>
                        <div className="sub">{selInv.creator_email} · {selInv.deliverables} · post by {selInv.post_deadline}</div>
                      </div>
                      <StatusPill status={selInv.status} showCode />
                    </div>
                    {thread(selInv.invite_id).length === 0 ? <Empty title="No emails yet" /> : thread(selInv.invite_id).map((m, k) => (
                      <div key={k} className={"mail " + m.dir}>
                        <div className="meta">
                          {m.dir === "out" ? <>Agent → {m.to} · {ACTION_LABEL[m.kind] ?? m.kind}</> : <>Creator ({m.from}) · {m.kind === "auto_reply" ? "auto-reply (ignored)" : "reply"}</>}
                          {" · "}{ist(m.t)}{m.dir === "out" && m.delivery ? ` · ${m.delivery === "sent" ? "emailed" : m.delivery === "recorded" ? "test outbox" : m.delivery}` : ""}{m.error ? ` · ${m.error}` : ""}
                        </div>
                        <div className="subj">{m.subject}</div>
                        <pre>{m.body}</pre>
                      </div>
                    ))}
                    {run.mode === "test" && !FINAL.includes(selInv.status) && (
                      <button className="btn soft sm" style={{ marginTop: 8 }} onClick={() => setTab("simulate")}><Icon name="reply" size={14} /> Simulate a reply from {selInv.creator_name}</button>
                    )}
                  </>
                ) : <Empty title="Pick an invite on the left" />}
              </div>
            </div>
          )}

          {tab === "manager" && (
            <div className="card">
              <h3>Emails to the manager</h3>
              <div className="sub">Escalations, late replies and the summary. These never go to creators.</div>
              {managerMail.length === 0 ? <Empty title="None yet">Escalations and the summary will appear here.</Empty> : managerMail.map((m, k) => (
                <div key={k} className="mail out">
                  <div className="meta">→ {m.to} · {m.kind === "escalation" ? "Escalation" : m.kind === "late_reply" ? "Reply after final status" : m.kind === "summary" ? "Summary" : m.kind} · {ist(m.sent_at)} · {m.delivery === "sent" ? "emailed" : "test outbox"}</div>
                  <div className="subj">{m.subject}</div>
                  <pre>{m.body}</pre>
                  {m.invite_id && <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => openThread(m.invite_id!)}>Open {m.invite_id} conversation</button>}
                </div>
              ))}
            </div>
          )}

          {tab === "summary" && (
            <div className="card">
              <h3>Creator outreach summary</h3>
              <div className="sub">One email per manager, sent once every invitation is final. Exact format: <span className="mono">INV-001 | CONFIRMED | 12000</span>.</div>
              {run.summaries.length ? run.summaries.map((s) => (
                <div key={s.manager_email} style={{ marginTop: 10 }}>
                  <div className="small muted">To {s.manager_email} · subject “Creator outreach summary” · {ist(s.sent_at)}</div>
                  <pre style={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 10, padding: 12, marginTop: 6 }}>{s.lines.join("\n")}</pre>
                </div>
              )) : <Empty title="Not sent yet">Waiting until every invitation is final ({c.in_progress} still open).</Empty>}
            </div>
          )}

          {tab === "simulate" && run.mode === "test" && (
            <div className="grid g3">
              <div className="card demo span2">
                <h3>DEMO — simulated creator reply</h3>
                <div className="sub">Test mode only. The reply goes through the same handler as real email. Nothing is actually sent.</div>
                <label className="small muted">Invite</label>
                <div style={{ margin: "4px 0 10px" }}>
                  <select value={sel} onChange={(e) => setSel(e.target.value)} style={{ minWidth: 280 }}>
                    {inv.map((i) => <option key={i.invite_id} value={i.invite_id}>{i.invite_id} · {i.creator_name ?? i.creator_id} ({i.status})</option>)}
                  </select>
                </div>
                <textarea placeholder='e.g. "Can you do 12k?"' value={simBody} onChange={(e) => setSimBody(e.target.value)} />
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  <button className="btn" onClick={simulate} disabled={!simBody.trim() || busy}><Icon name="reply" size={14} /> Send simulated reply</button>
                  <button className="btn ghost" onClick={fastForward} disabled={busy}><Icon name="forward" size={14} /> Fast-forward 30 min</button>
                  <button className="btn ghost" onClick={() => setTab("threads")}><Icon name="mail" size={14} /> See conversation</button>
                </div>
              </div>
              <div className="card">
                <h3>Try these</h3>
                <div className="sub">Click one to put it in the box.</div>
                {["Yes, happy to do it!", "Can you do 12k?", "₹20,000", "OK 14k works", "Yes at 10k but I need 3-month exclusivity", "What's the posting deadline?", "Maybe", "Please stop emailing me", "No thanks, I'll pass on this one."].map((x) => (
                  <button key={x} className="btn soft sm" style={{ margin: "0 6px 6px 0" }} onClick={() => setSimBody(x)}>{x}</button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
