"use client";
import { useState } from "react";
import { useStage, InviteTable, EmptyStage } from "../components/invites";

const FILTERS = [
  { key: "all", label: "All replies" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "COUNTER_SENT", label: "Counter sent" },
  { key: "CLARIFY_SENT", label: "Clarifying" },
  { key: "DECLINED", label: "Declined" },
  { key: "ESCALATED", label: "Escalated" },
];

export default function Replies() {
  const { rows, error } = useStage("replies");
  const [f, setF] = useState("all");
  const list = rows?.filter((r) => f === "all" || r.status === f) ?? null;
  return (
    <>
      <p className="lead">
        When a creator replies, the AI only reads <i>what they mean</i>. Fees are decided by fixed rules: anything up to the approved
        max is agreed; above it, <b>one</b> counter at the max, then a polite no. Unclear replies get one clarifying question.
      </p>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        {[
          ["t-mint", "Agreed within budget", "Fee ≤ max → confirmed at their fee"],
          ["t-lav", "One counter", "Fee > max → we offer the max, once"],
          ["t-peach", "One clarification", "Unclear → ask once, then treat as no"],
          ["t-rose", "Polite close", "Still above max, or declined"],
        ].map(([tone, a, b]) => (
          <div key={a} className="card"><span className={`pill ${tone}`}>{a}</span><div className="small muted" style={{ marginTop: 8 }}>{b}</div></div>
        ))}
      </div>
      <div className="seg" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        {FILTERS.map((x) => (
          <button key={x.key} className={f === x.key ? "on" : ""} onClick={() => setF(x.key)}>
            {x.label} ({x.key === "all" ? rows?.length ?? 0 : rows?.filter((r) => r.status === x.key).length ?? 0})
          </button>
        ))}
      </div>
      {error && <div className="errors">{error}</div>}
      <InviteTable rows={list} cols={["invite", "creator", "reply", "action", "status", "fee", "budget", "activity"]} empty={<EmptyStage text="No creator has replied yet. Replies are picked up within a minute." />} />
    </>
  );
}
