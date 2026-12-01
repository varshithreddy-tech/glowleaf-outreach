"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "./shell";
import { StatusPill, ModePill, inr, ago, Empty } from "./ui";

export interface InviteRow {
  run_id: string; invite_id: string; status: string; fee: number | null; offer: number;
  counter_used: boolean; clarification_used: boolean; reminder_sent: boolean; creator_replied: boolean;
  campaign: string; deliverables: string; post_deadline: string; manager_email: string;
  creator_id: string; name: string; email: string; standard_fee: number; max_fee: number; mode: string; file_name: string;
  last_reply: string | null; last_out_kind: string | null; offer_delivery: string | null; last_activity: string | null;
}

export function useStage(stage: string) {
  const { mode, dash } = useApp();
  const [rows, setRows] = useState<InviteRow[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/pipeline?stage=${stage}&mode=${mode}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (live) { if (j.error) setError(j.error); else setRows(j.invites); } })
      .catch((e) => live && setError(String(e)));
    return () => { live = false; };
    // dash changes on every refresh → re-fetch the list too
  }, [stage, mode, dash]);
  return { rows, error };
}

export const ACTION_LABEL: Record<string, string> = {
  offer: "Offer sent", confirm: "Confirmation sent", counter: "Counter offer sent", polite_no: "Polite no sent",
  clarify: "Asked to clarify", reminder: "Reminder sent", answer: "Question answered", thanks_decline: "Thank-you sent",
  close_unclear: "Closed (still unclear)", escalation: "Escalated to manager", late_reply: "Forwarded to manager",
};

export type Col = "invite" | "creator" | "campaign" | "offer" | "fee" | "delivery" | "status" | "reply" | "action" | "budget" | "activity" | "mode";

export function InviteTable({ rows, cols, empty }: { rows: InviteRow[] | null; cols: Col[]; empty: React.ReactNode }) {
  const router = useRouter();
  if (rows === null) return <div className="card"><div className="empty">Loading…</div></div>;
  if (rows.length === 0) return <div className="card">{empty}</div>;
  const head: Record<Col, string> = {
    invite: "Invite", creator: "Creator", campaign: "Campaign", offer: "Offer on table", fee: "Agreed fee", delivery: "Delivery",
    status: "Status", reply: "Their latest reply", action: "Agent's last action", budget: "Std / max", activity: "Last activity", mode: "Run",
  };
  const open = (r: InviteRow) => router.push(`/runs/${r.run_id}?invite=${encodeURIComponent(r.invite_id)}`);
  return (
    <div className="tablewrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c} className={["offer", "fee", "budget"].includes(c) ? "num" : ""}>{head[c]}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.run_id + r.invite_id} className="click" onClick={() => open(r)} title="Open this conversation">
              {cols.map((c) => {
                switch (c) {
                  case "invite": return <td key={c}><b>{r.invite_id}</b></td>;
                  case "creator": return <td key={c}>{r.name}<div className="small muted">{r.email}</div></td>;
                  case "campaign": return <td key={c}>{r.campaign}<div className="small muted">{r.deliverables}</div></td>;
                  case "offer": return <td key={c} className="num">{inr(r.offer)}</td>;
                  case "fee": return <td key={c} className="num"><b>{r.fee != null ? inr(r.fee) : "-"}</b></td>;
                  case "budget": return <td key={c} className="num small">{inr(r.standard_fee)} / {inr(r.max_fee)}</td>;
                  case "delivery": return <td key={c}><span className={`pill ${r.offer_delivery === "sent" ? "t-mint" : r.offer_delivery === "failed" ? "t-rose" : "t-butter"}`}>{r.offer_delivery === "sent" ? "Emailed" : r.offer_delivery === "failed" ? "Failed" : r.offer_delivery === "recorded" ? "Test outbox" : "—"}</span></td>;
                  case "status": return <td key={c}><StatusPill status={r.status} /></td>;
                  case "reply": return <td key={c} style={{ maxWidth: 320 }}>{r.last_reply ? <span>“{r.last_reply.slice(0, 140)}{r.last_reply.length > 140 ? "…" : ""}”</span> : <span className="muted">No reply yet</span>}</td>;
                  case "action": return <td key={c}>{r.last_out_kind ? ACTION_LABEL[r.last_out_kind] ?? r.last_out_kind : "—"}</td>;
                  case "activity": return <td key={c} className="small muted">{ago(r.last_activity)}</td>;
                  case "mode": return <td key={c}><ModePill mode={r.mode} /></td>;
                }
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyStage({ text }: { text: string }) {
  return <Empty title="Nothing here yet">{text}</Empty>;
}
