"use client";
import Link from "next/link";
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

export function Kpi({ href, icon, tone, label, value, foot }: { href: string; icon: string; tone: string; label: string; value: string | number; foot?: string }) {
  return (
    <Link href={href} className="card kpi">
      <div className="k-top">
        <span className={`k-icon ${tone}`}><Icon name={icon} /></span>
        <span className="k-go"><Icon name="arrow" size={16} /></span>
      </div>
      <div className="k-label">{label}</div>
      <div className="k-value">{value}</div>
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
    { v: c.in_progress, col: "var(--c-progress)", l: "In progress" },
    { v: c.escalated, col: "var(--c-escalated)", l: "Escalated" },
    { v: c.declined, col: "var(--c-declined)", l: "Declined" },
    { v: c.no_response, col: "var(--c-noresp)", l: "No response" },
  ].filter((p) => p.v > 0);
  return (
    <div className="progress" title={parts.map((p) => `${p.l}: ${p.v}`).join(" · ")}>
      {parts.map((p) => <span key={p.l} style={{ width: `${(100 * p.v) / total}%`, background: p.col }} />)}
    </div>
  );
}
