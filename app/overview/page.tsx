"use client";
import Link from "next/link";
import { useApp, STEPS } from "../components/shell";
import { Kpi, inr, pct, ago, OutcomeProgress, Empty } from "../components/ui";
import { Funnel, OutcomeBar, ActivityBars } from "../components/charts";
import { Icon } from "../components/icons";
import { ACTION_LABEL } from "../components/invites";

export default function Overview() {
  const { dash } = useApp();
  if (!dash) return <div className="card"><div className="empty">Loading dashboard…</div></div>;
  const t = dash.totals;
  const stepValues: Record<string, number | string> = {
    "/": t.campaigns, "/offers": t.invites, "/replies": t.replied, "/escalations": t.escalated, "/follow-ups": t.in_progress, "/deals": t.confirmed,
  };
  const stepNote: Record<string, string> = {
    "/": "campaigns uploaded", "/offers": "offers sent", "/replies": "creators replied", "/escalations": "need manager", "/follow-ups": "still open", "/deals": "deals closed",
  };
  const saved = t.max_of_confirmed - t.spend;

  return (
    <>
      <div className="hero" style={{ margin: "4px 0 26px" }}>
        <span className="eyebrow">Live · inbox checked every minute</span>
        <h2 style={{ fontSize: 34, lineHeight: 1.1, letterSpacing: "-0.03em", margin: "14px 0 8px", fontWeight: 800, maxWidth: 720 }}>
          Every creator deal, tracked from first offer to signed fee.
        </h2>
        <p className="lead" style={{ marginBottom: 16 }}>Each campaign moves through six steps. Click any step, number or chart to see the creators behind it.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/" className="btn">Start a campaign <span className="chip"><Icon name="arrow" size={14} /></span></Link>
          <Link href="/campaigns" className="btn ghost">See campaigns</Link>
        </div>
      </div>

      <div className="steps-row" style={{ marginBottom: 18 }}>
        {STEPS.map((s) => (
          <Link key={s.href} href={s.href} className="step-card">
            <div className="n">STEP {s.n}</div>
            <div className="v">{stepValues[s.href]}</div>
            <div className="l"><b style={{ color: "var(--ink)" }}>{s.label}</b><br />{stepNote[s.href]}</div>
          </Link>
        ))}
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi href="/offers" icon="users" tone="t-sky" label="Creators reached" value={t.creators} foot={`${t.invites} offers across ${t.campaigns} campaign${t.campaigns === 1 ? "" : "s"}`} />
        <Kpi href="/replies" icon="reply" tone="t-lav" label="Reply rate" value={pct(t.replied, t.invites)} foot={`${t.replied} of ${t.invites} replied · ${t.countered} countered`} />
        <Kpi href="/deals" icon="check" tone="t-mint" label="Deals confirmed" value={t.confirmed} foot={`Close rate ${pct(t.confirmed, t.invites)}`} />
        <Kpi href="/deals" icon="rupee" tone="t-peach" label="Committed spend" value={inr(t.spend)} foot={t.confirmed ? `${inr(saved)} under approved max` : "No deals yet"} />
      </div>

      <div className="grid g2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><div><h3>Outreach funnel</h3><div className="sub">How far each invite has got. Click a bar for its step.</div></div></div>
          <Funnel data={dash.funnel} links={["/offers", "/replies", "/replies", "/deals"]} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Where every invite stands</h3><div className="sub">{t.invites} invites · click a segment or label</div></div></div>
          <OutcomeBar data={dash.outcomes} />
          <div className="grid g3" style={{ marginTop: 16, gap: 10 }}>
            <Link href="/escalations" className="card kpi" style={{ padding: 12, boxShadow: "none" }}>
              <div className="small muted"><Icon name="flag" size={13} /> Waiting on manager</div><div style={{ fontSize: 20, fontWeight: 700 }}>{t.escalated}</div>
            </Link>
            <Link href="/follow-ups" className="card kpi" style={{ padding: 12, boxShadow: "none" }}>
              <div className="small muted"><Icon name="clock" size={13} /> Reminders sent</div><div style={{ fontSize: 20, fontWeight: 700 }}>{t.reminded}</div>
            </Link>
            <Link href="/" className="card kpi" style={{ padding: 12, boxShadow: "none" }}>
              <div className="small muted"><Icon name="alert" size={13} /> Uploads rejected</div><div style={{ fontSize: 20, fontWeight: 700 }}>{t.uploads_rejected}</div>
            </Link>
          </div>
        </div>
      </div>

      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="card span2">
          <h3>Email activity · last 14 days</h3>
          <div className="sub">Emails the agent sent vs replies it received (hover a day).</div>
          <ActivityBars data={dash.daily} />
        </div>
        <div className="card">
          <h3>Latest activity</h3>
          <div className="sub">Click an item to open its conversation.</div>
          {dash.activity.length === 0 ? <Empty title="No emails yet">Upload a roster to start.</Empty> : (
            <div>
              {dash.activity.slice(0, 6).map((a, i) => (
                <Link key={i} href={`/runs/${a.run_id}${a.invite_id ? `?invite=${a.invite_id}` : ""}`} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--line)", color: "var(--ink)", textDecoration: "none" }}>
                  <span className={`k-icon ${a.direction === "in" ? "t-butter" : "t-sky"}`} style={{ width: 28, height: 28, borderRadius: 8, display: "grid", placeItems: "center", flex: "none" }}>
                    <Icon name={a.direction === "in" ? "inbox" : "send"} size={14} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {a.direction === "in" ? `Reply from ${a.who}` : ACTION_LABEL[a.kind] ?? a.kind}
                    </span>
                    <span className="small muted" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.subject}</span>
                    <span className="small muted">{ago(a.at)}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Recent campaigns</h3><div className="sub">Progress of each uploaded roster.</div></div>
          <Link href="/campaigns" className="btn ghost sm">View all <Icon name="arrow" size={14} /></Link>
        </div>
        {dash.campaigns.length === 0 ? <Empty title="No campaigns yet"><Link href="/">Upload your first roster</Link></Empty> : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Campaign</th><th>Invites</th><th style={{ width: "28%" }}>Progress</th><th className="num">Confirmed</th><th className="num">Spend</th><th>Uploaded</th></tr></thead>
              <tbody>
                {dash.campaigns.slice(0, 5).map((c) => (
                  <tr key={c.run_id} className="click" onClick={() => (window.location.href = `/runs/${c.run_id}`)}>
                    <td><b>{c.campaign ?? (c.run_status === "rejected" ? "Rejected upload" : "—")}</b><div className="small muted">{c.file_name}</div></td>
                    <td>{c.invites}</td>
                    <td>{c.run_status === "rejected" ? <span className="pill t-rose">Rejected</span> : <OutcomeProgress c={c} />}</td>
                    <td className="num">{c.confirmed}</td>
                    <td className="num">{inr(c.spend)}</td>
                    <td className="small muted">{ago(c.created_at)}</td>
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
