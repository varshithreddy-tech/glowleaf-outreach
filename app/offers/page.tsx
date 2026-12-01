"use client";
import { useState } from "react";
import { useStage, InviteTable, EmptyStage } from "../components/invites";
import { inr } from "../components/ui";

export default function Offers() {
  const { rows, error } = useStage("offers");
  const [filter, setFilter] = useState<"all" | "sent" | "recorded" | "failed">("all");
  const list = rows?.filter((r) => filter === "all" || r.offer_delivery === filter) ?? null;
  const count = (d: string) => rows?.filter((r) => r.offer_delivery === d).length ?? 0;
  const value = rows?.reduce((a, r) => a + r.standard_fee, 0) ?? 0;
  return (
    <>
      <p className="lead">Every invitation starts with one offer email at the creator's <b>standard fee</b>. The subject always starts with the invite ID, e.g. <span className="mono">[INV-001]</span>, so each creator keeps one thread.</p>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card"><div className="small muted">Offers</div><div style={{ fontSize: 24, fontWeight: 700 }}>{rows?.length ?? "…"}</div></div>
        <div className="card"><div className="small muted">Emailed (live)</div><div style={{ fontSize: 24, fontWeight: 700 }}>{count("sent")}</div></div>
        <div className="card"><div className="small muted">Test outbox</div><div style={{ fontSize: 24, fontWeight: 700 }}>{count("recorded")}</div></div>
        <div className="card"><div className="small muted">Total offered at standard fee</div><div style={{ fontSize: 24, fontWeight: 700 }}>{inr(value)}</div></div>
      </div>
      <div className="seg" style={{ marginBottom: 12 }}>
        {(["all", "sent", "recorded", "failed"] as const).map((f) => (
          <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f === "sent" ? `Emailed (${count("sent")})` : f === "recorded" ? `Test outbox (${count("recorded")})` : `Failed (${count("failed")})`}
          </button>
        ))}
      </div>
      {error && <div className="errors">{error}</div>}
      <InviteTable rows={list} cols={["invite", "creator", "campaign", "offer", "delivery", "status", "activity", "mode"]} empty={<EmptyStage text="Upload a roster in step 1 to send offers." />} />
    </>
  );
}
