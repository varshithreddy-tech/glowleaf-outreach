"use client";
import Link from "next/link";
import { useStage, EmptyStage } from "../components/invites";
import { Icon } from "../components/icons";
import { inr, ago, ModePill } from "../components/ui";

export default function Escalations() {
  const { rows, error } = useStage("escalations");
  return (
    <>
      <p className="lead">
        When a creator asks for something the brief doesn't cover (exclusivity, using their content in ads, free products, travel,
        upfront payment, or a question the brief can't answer), the agent neither agrees nor refuses. The manager gets a separate
        email <span className="mono">ESCALATION [INV-xxx]</span> and the creator hears nothing more from the agent.
      </p>
      {error && <div className="errors">{error}</div>}
      {rows === null ? <div className="card"><div className="empty">Loading…</div></div> : rows.length === 0 ? (
        <div className="card"><EmptyStage text="No escalations. Off-brief asks will appear here for the manager's decision." /></div>
      ) : (
        <div className="grid g2">
          {rows.map((r) => (
            <div key={r.run_id + r.invite_id} className="card">
              <div className="card-head">
                <div>
                  <span className="pill t-butter"><Icon name="flag" size={12} /> Needs manager decision</span>
                  <h3 style={{ marginTop: 8 }}>{r.name} · {r.invite_id}</h3>
                  <div className="sub">{r.campaign} · {r.email}</div>
                </div>
                <ModePill mode={r.mode} />
              </div>
              <div className="small muted">What they wrote</div>
              <blockquote style={{ margin: "6px 0 12px", padding: "10px 12px", background: "var(--butter)", borderRadius: 10, color: "var(--ink)" }}>
                {r.last_reply ? `“${r.last_reply}”` : "—"}
              </blockquote>
              <div className="small" style={{ display: "flex", gap: 16, flexWrap: "wrap", color: "var(--ink-2)" }}>
                <span>Offer on the table: <b>{inr(r.offer)}</b></span>
                <span>Standard / max: {inr(r.standard_fee)} / {inr(r.max_fee)}</span>
                <span>Manager: {r.manager_email}</span>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 14, alignItems: "center" }}>
                <Link href={`/runs/${r.run_id}?invite=${r.invite_id}`} className="btn sm"><Icon name="mail" size={14} /> Open conversation</Link>
                <span className="small muted">Escalated {ago(r.last_activity)} · the manager replies to the creator directly</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
