"use client";
import Link from "next/link";
import { useApp } from "../components/shell";
import { useStage, InviteTable, EmptyStage } from "../components/invites";
import { inr, pct, OutcomeProgress } from "../components/ui";
import { Icon } from "../components/icons";

export default function Deals() {
  const { dash } = useApp();
  const { rows, error } = useStage("deals");
  const t = dash?.totals;
  const done = dash?.campaigns.filter((c) => c.completed_at) ?? [];
  return (
    <>
      <p className="lead">
        A deal exists only when a creator clearly says yes to a specific fee, never above their approved max. When every invite in a campaign is final,
        the manager gets <b>one</b> email, <span className="mono">Creator outreach summary</span>, with one line per invite.
      </p>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="card"><div className="small muted">Deals confirmed</div><div style={{ fontSize: 24, fontWeight: 700 }}>{t?.confirmed ?? "…"}</div><div className="small muted">Close rate {t ? pct(t.confirmed, t.invites) : "–"}</div></div>
        <div className="card"><div className="small muted">Committed spend</div><div style={{ fontSize: 24, fontWeight: 700 }}>{inr(t?.spend ?? 0)}</div></div>
        <div className="card"><div className="small muted">At standard fees this would be</div><div style={{ fontSize: 24, fontWeight: 700 }}>{inr(t?.std_of_confirmed ?? 0)}</div></div>
        <div className="card"><div className="small muted">Kept under approved max</div><div style={{ fontSize: 24, fontWeight: 700, color: "var(--mint-ink)" }}>{inr((t?.max_of_confirmed ?? 0) - (t?.spend ?? 0))}</div></div>
      </div>

      <h3 style={{ margin: "6px 0 10px" }}>Confirmed deals</h3>
      {error && <div className="errors">{error}</div>}
      <InviteTable rows={rows} cols={["invite", "creator", "campaign", "fee", "budget", "action", "activity", "mode"]} empty={<EmptyStage text="No confirmed deals yet." />} />

      <h3 style={{ margin: "22px 0 10px" }}>Summaries sent to managers</h3>
      <div className="card">
        {done.length === 0 ? <EmptyStage text="A summary is sent once every invite in a campaign is final." /> : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Campaign</th><th style={{ width: "30%" }}>Outcome</th><th className="num">Confirmed</th><th className="num">Spend</th><th /></tr></thead>
              <tbody>
                {done.map((c) => (
                  <tr key={c.run_id}>
                    <td><b>{c.campaign ?? "—"}</b><div className="small muted">{c.file_name}</div></td>
                    <td><OutcomeProgress c={c} /></td>
                    <td className="num">{c.confirmed} / {c.invites}</td>
                    <td className="num">{inr(c.spend)}</td>
                    <td><Link href={`/runs/${c.run_id}?tab=summary`} className="btn ghost sm"><Icon name="file" size={14} /> View summary</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
