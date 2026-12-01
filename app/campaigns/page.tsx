"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "../components/shell";
import { ModePill, OutcomeProgress, inr, ago, Empty } from "../components/ui";
import { Icon } from "../components/icons";

export default function Campaigns() {
  const router = useRouter();
  const { dash } = useApp();
  const [f, setF] = useState<"all" | "open" | "complete" | "rejected">("all");
  const list = (dash?.campaigns ?? []).filter((c) =>
    f === "all" ? true : f === "rejected" ? c.run_status === "rejected" : f === "complete" ? !!c.completed_at : c.run_status !== "rejected" && !c.completed_at);
  return (
    <>
      <p className="lead">Every roster you uploaded. Open one to see each creator's status, the full email threads, escalations and the summary.</p>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <div className="seg">
          {(["all", "open", "complete", "rejected"] as const).map((x) => (
            <button key={x} className={f === x ? "on" : ""} onClick={() => setF(x)}>{x === "all" ? "All" : x === "open" ? "In progress" : x === "complete" ? "Complete" : "Rejected"}</button>
          ))}
        </div>
        <Link href="/" className="btn sm"><Icon name="plus" size={14} /> New campaign</Link>
      </div>
      {!dash ? <div className="card"><div className="empty">Loading…</div></div> : list.length === 0 ? <div className="card"><Empty title="No campaigns here" /></div> : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Campaign</th><th>Run</th><th>Status</th><th style={{ width: "26%" }}>Outcome</th><th className="num">Invites</th><th className="num">Confirmed</th><th className="num">Spend</th><th>Uploaded</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.run_id} className="click" onClick={() => router.push(`/runs/${c.run_id}`)}>
                  <td><b>{c.campaign ?? (c.run_status === "rejected" ? "Rejected upload" : "—")}</b><div className="small muted">{c.file_name} · {c.run_id}</div></td>
                  <td><ModePill mode={c.mode} /></td>
                  <td>{c.run_status === "rejected" ? <span className="pill t-rose">Rejected</span> : c.completed_at ? <span className="pill t-mint">Complete</span> : <span className="pill t-sky">In progress</span>}</td>
                  <td>{c.run_status === "rejected" ? <span className="small muted">Nothing was sent</span> : <OutcomeProgress c={c} />}</td>
                  <td className="num">{c.invites}</td>
                  <td className="num">{c.confirmed}</td>
                  <td className="num">{inr(c.spend)}</td>
                  <td className="small muted">{ago(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
