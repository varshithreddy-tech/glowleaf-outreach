"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

export const inr = (n: number | null | undefined) => (n == null ? "-" : "₹" + Math.round(n).toLocaleString("en-IN"));
export const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) + "%" : "–");
export const ist = (s?: string | null) =>
  s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
export const ago = (s?: string | null) => {
  if (!s) return "";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
};

const STATUS: Record<string, { label: string; tone: string; icon: string }> = {
  OFFER_SENT: { label: "Awaiting reply", tone: "t-sky", icon: "send" },
  COUNTER_SENT: { label: "Counter sent", tone: "t-lav", icon: "reply" },
  CLARIFY_SENT: { label: "Clarifying", tone: "t-peach", icon: "reply" },
  REMINDER_SENT: { label: "Reminder sent", tone: "t-butter", icon: "clock" },
  CONFIRMED: { label: "Confirmed", tone: "t-mint", icon: "check" },
  DECLINED: { label: "Declined", tone: "t-rose", icon: "x" },
  NO_RESPONSE: { label: "No response", tone: "t-slate", icon: "clock" },
  ESCALATED: { label: "Escalated", tone: "t-butter", icon: "flag" },
};

/** Status chip: icon + label + the exact status code, never colour alone. */
export function StatusPill({ status, showCode = false }: { status: string; showCode?: boolean }) {
  const s = STATUS[status] ?? { label: status, tone: "t-slate", icon: "overview" };
  return (
    <span className={`pill ${s.tone}`} title={status}>
      <Icon name={s.icon} size={12} /> {s.label}
      {showCode && <span style={{ opacity: 0.65, fontWeight: 500 }}>· {status}</span>}
    </span>
  );
}

export function ModePill({ mode }: { mode: string }) {
  return <span className={`pill ${mode === "live" ? "t-mint" : "t-butter"}`}>{mode === "live" ? "Live" : "Test"}</span>;
}

/** Animates the number inside a value like "₹26,000", "40%" or 5 from 0 when it appears or changes. */
export function CountUp({ value }: { value: string | number }) {
  const text = String(value);
  const m = text.match(/^(\D*)([\d,]+(?:\.\d+)?)(.*)$/);
  const target = m ? Number(m[2].replace(/,/g, "")) : NaN;
  const [shown, setShown] = useState(Number.isFinite(target) ? 0 : NaN);
  const from = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(target); from.current = target; return; }
    const start = performance.now(), a = from.current, dur = 900;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(a + (target - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m || !Number.isFinite(target)) return <>{text}</>;
  const grouped = m[2].includes(",");
  const n = Math.round(shown);
  return <>{m[1]}{grouped ? n.toLocaleString("en-IN") : n}{m[3]}</>;
}

export function Kpi({ href, icon, tone, label, value, foot }: { href: string; icon: string; tone: string; label: string; value: string | number; foot?: string }) {
  return (
    <Link href={href} className="card kpi">
      <div className="k-top">
        <span className={`k-icon ${tone}`}><Icon name={icon} /></span>
        <span className="k-go"><Icon name="arrow" size={16} /></span>
      </div>
      <div className="k-label">{label}</div>
      <div className="k-value"><CountUp value={value} /></div>
      {foot && <div className="k-foot">{foot}</div>}
    </Link>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{title}</div>
      <div>{children}</div>
    </div>
  );
}

/** Segmented progress bar of invite outcomes. */
export function OutcomeProgress({ c }: { c: { invites: number; confirmed: number; in_progress: number; escalated: number; declined: number; no_response: number } }) {
  const total = Math.max(1, c.invites);
  const parts = [
    { v: c.confirmed, col: "var(--c-confirmed)", l: "Confirmed" },
    { v: c.escalated, col: "var(--c-escalated)", l: "Escalated" },
    { v: c.in_progress, col: "var(--c-progress)", l: "In progress" },
    { v: c.declined, col: "var(--c-declined)", l: "Declined" },
    { v: c.no_response, col: "var(--c-noresp)", l: "No response" },
  ].filter((p) => p.v > 0);
  return (
    <div className="progress" title={parts.map((p) => `${p.l}: ${p.v}`).join(" · ")}>
      {parts.map((p) => <span key={p.l} style={{ width: `${(100 * p.v) / total}%`, background: p.col }} />)}
    </div>
  );
}
