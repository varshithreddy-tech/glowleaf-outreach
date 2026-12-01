"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Icon } from "./icons";

export type Mode = "all" | "live" | "test";

export interface Totals {
  campaigns: number; campaigns_completed: number; uploads_rejected: number; invites: number; creators: number;
  confirmed: number; declined: number; no_response: number; escalated: number; in_progress: number;
  replied: number; negotiated: number; countered: number; reminded: number;
  spend: number; std_of_confirmed: number; max_of_confirmed: number;
}
export interface Dash {
  mode: Mode;
  totals: Totals;
  funnel: { stage: string; value: number }[];
  outcomes: { key: string; label: string; value: number }[];
  daily: { day: string; sent: number; replies: number }[];
  campaigns: {
    run_id: string; mode: string; run_status: string; file_name: string; campaign: string | null; created_at: string; completed_at: string | null;
    invites: number; confirmed: number; declined: number; no_response: number; escalated: number; in_progress: number; spend: number;
  }[];
  activity: { at: string; run_id: string; invite_id: string | null; direction: string; kind: string; subject: string; who: string; mode: string }[];
}

interface Ctx { mode: Mode; setMode: (m: Mode) => void; dash: Dash | null; refresh: () => void; }
const AppCtx = createContext<Ctx>({ mode: "live", setMode: () => {}, dash: null, refresh: () => {} });
export const useApp = () => useContext(AppCtx);

export const STEPS = [
  { href: "/", n: 1, label: "Upload roster", icon: "upload", title: "Upload a creator roster", count: (_t: Totals) => null as number | null },
  { href: "/offers", n: 2, label: "Offers sent", icon: "send", title: "Offers sent", count: (t: Totals) => t.invites },
  { href: "/replies", n: 3, label: "Replies & negotiation", icon: "reply", title: "Replies & negotiation", count: (t: Totals) => t.replied },
  { href: "/escalations", n: 4, label: "Escalations", icon: "flag", title: "Escalations to the manager", count: (t: Totals) => t.escalated },
  { href: "/follow-ups", n: 5, label: "Follow-ups", icon: "clock", title: "Follow-ups: reminders & silence", count: (t: Totals) => t.in_progress },
  { href: "/deals", n: 6, label: "Deals & summary", icon: "check", title: "Deals & manager summaries", count: (t: Totals) => t.confirmed },
];

function titleFor(path: string): { crumb: string; title: string } {
  if (path === "/overview") return { crumb: "Dashboard", title: "Outreach overview" };
  if (path === "/campaigns") return { crumb: "Records", title: "Campaigns" };
  if (path.startsWith("/runs/")) return { crumb: "Campaigns", title: "Campaign detail" };
  const s = STEPS.find((x) => x.href === path);
  if (s) return { crumb: `Step ${s.n} of 6`, title: s.title };
  return { crumb: "", title: "Glowleaf" };
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  // The tool is live-only: every page shows real (live) campaigns.
  const mode: Mode = "live";
  const setMode = () => {};
  const [dash, setDash] = useState<Dash | null>(null);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/dashboard?mode=${mode}`, { cache: "no-store" });
      if (r.ok) setDash(await r.json());
    } catch {}
  }, [mode]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 30000);
    return () => clearInterval(t);
  }, [refresh, path]);

  // Light / dark theme, remembered per browser (the inline script in layout.tsx applies it before paint).
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("glowleaf.theme", next); } catch {}
  };
  const [spinning, setSpinning] = useState(false);
  const doRefresh = async () => { setSpinning(true); await refresh(); setTimeout(() => setSpinning(false), 500); };

  const { crumb, title } = titleFor(path);
  const t = dash?.totals;
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  return (
    <AppCtx.Provider value={{ mode, setMode, dash, refresh }}>
      <div className="bg-glow" aria-hidden="true"><span className="b1" /><span className="b2" /><span className="b3" /></div>
      <div className="app">
        <aside className="side">
          <Link href="/overview" className="brand">
            <span className="brand-mark"><Icon name="check" /></span>
            <span><b>Glowleaf</b><span>Creator outreach</span></span>
          </Link>
          <nav className="nav" aria-label="Main">
            <div className="nav-label">Dashboard</div>
            <Link href="/overview" className={isActive("/overview") ? "active" : ""}>
              <span className="icon"><Icon name="overview" /></span> Overview
            </Link>
            <div className="nav-label">Outreach process</div>
            {STEPS.map((s, i) => {
              const c = t ? s.count(t) : null;
              return (
                <Link key={s.href} href={s.href} className={isActive(s.href) ? "active" : ""} title={s.title}>
                  {i < STEPS.length - 1 && <span className="rail" aria-hidden="true" />}
                  <span className="step">{s.n}</span> {s.label}
                  {c != null && <span className="count">{c}</span>}
                </Link>
              );
            })}
            <div className="nav-label">Records</div>
            <Link href="/campaigns" className={isActive("/campaigns") || path.startsWith("/runs/") ? "active" : ""}>
              <span className="icon"><Icon name="folder" /></span> Campaigns
              {t && <span className="count">{t.campaigns}</span>}
            </Link>
          </nav>
          <div className="side-foot">
            <div><span className="dot" />Inbox checked every minute</div>
            <div style={{ marginTop: 4 }}>Replies are read by AI; fees are set by fixed rules.</div>
          </div>
        </aside>
        <div className="main">
          <header className="topbar">
            <div>
              <div className="crumbs">{crumb}</div>
              <h1 className="page-title">{title}</h1>
            </div>
            <div className="row" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button className={"icon-btn" + (spinning ? " spin" : "")} onClick={doRefresh} title="Refresh numbers" aria-label="Refresh numbers"><Icon name="refresh" size={16} /></button>
              <button className="theme-toggle" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} title={theme === "dark" ? "Light theme" : "Dark theme"}>
                <span className="ic sun"><Icon name="sun" size={14} /></span>
                <span className="ic moon"><Icon name="moon" size={14} /></span>
                <span className="knob"><Icon name={theme === "dark" ? "moon" : "sun"} size={14} /></span>
              </button>
              <Link href="/" className="btn sm">New campaign <span className="chip"><Icon name="arrow" size={13} /></span></Link>
            </div>
          </header>
          <div className="content"><div className="page" key={path}>{children}</div></div>
        </div>
      </div>
    </AppCtx.Provider>
  );
}
