"use client";
import { useState } from "react";
import { useStage, InviteTable, EmptyStage } from "../components/invites";

const GROUPS = [
  { key: "waiting", label: "Waiting for creator", match: (s: string) => ["OFFER_SENT", "COUNTER_SENT", "CLARIFY_SENT"].includes(s), tone: "t-sky" },
  { key: "reminded", label: "Reminder sent", match: (s: string) => s === "REMINDER_SENT", tone: "t-butter" },
  { key: "noresp", label: "No response (closed)", match: (s: string) => s === "NO_RESPONSE", tone: "t-slate" },
];

export default function FollowUps() {
  const { rows, error } = useStage("followups");
  const [g, setG] = useState("waiting");
  const group = GROUPS.find((x) => x.key === g)!;
  const list = rows?.filter((r) => group.match(r.status)) ?? null;
  return (
    <>
      <p className="lead">
        Silence is handled automatically. <b>30 minutes</b> after our last email the creator gets <b>one</b> reminder; <b>30 minutes</b> after that the
        invite is closed: <i>No response</i> if they never replied, <i>Declined</i> if they replied but never said a clear yes. Nobody is chased twice.
      </p>
      <div className="grid g3" style={{ marginBottom: 16 }}>
        {GROUPS.map((x) => (
          <button key={x.key} className="card kpi" onClick={() => setG(x.key)} style={{ textAlign: "left", cursor: "pointer", outline: g === x.key ? "2px solid var(--primary)" : "none" }}>
            <span className={`pill ${x.tone}`}>{x.label}</span>
            <div className="k-value" style={{ marginTop: 8 }}>{rows ? rows.filter((r) => x.match(r.status)).length : "…"}</div>
            <div className="k-foot">Click to show these creators</div>
          </button>
        ))}
      </div>
      {error && <div className="errors">{error}</div>}
      <InviteTable rows={list} cols={["invite", "creator", "campaign", "status", "offer", "action", "activity", "mode"]} empty={<EmptyStage text={`No invites in “${group.label}”.`} />} />
    </>
  );
}
