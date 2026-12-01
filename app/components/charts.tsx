"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CountUp } from "./ui";

type Tip = { x: number; y: number; lines: [string, string][] } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
      {tip.lines.map(([a, b], i) => (
        <div key={i}>{i === 0 ? <b>{a}</b> : <>{a}: <b>{b}</b></>}</div>
      ))}
    </div>
  );
}

/** Funnel: invited → replied → negotiated → confirmed. Ordinal single-hue ramp, direct labels. */
export function Funnel({ data, links }: { data: { stage: string; value: number }[]; links: string[] }) {
  const router = useRouter();
  const [tip, setTip] = useState<Tip>(null);
  const top = Math.max(1, data[0]?.value ?? 1);
  const ramp = ["var(--f1)", "var(--f2)", "var(--f3)", "var(--f4)"];
  return (
    <div>
      {data.map((d, i) => {
        const w = Math.max(d.value > 0 ? 2 : 0, (100 * d.value) / top);
        return (
          <div
            key={d.stage}
            role="link"
            tabIndex={0}
            onClick={() => router.push(links[i])}
            onKeyDown={(e) => e.key === "Enter" && router.push(links[i])}
            onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, lines: [[d.stage, ""], ["Invites", String(d.value)], ["Of invited", top ? Math.round((100 * d.value) / top) + "%" : "–"]] })}
            onMouseLeave={() => setTip(null)}
            style={{ display: "grid", gridTemplateColumns: "108px 1fr 92px", alignItems: "center", gap: 10, padding: "7px 0", cursor: "pointer" }}
          >
            <span style={{ color: "var(--ink-2)" }}>{d.stage}</span>
            <span style={{ background: "var(--grid)", borderRadius: 6, height: 22, position: "relative" }}>
              <span className="bar-grow" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${w}%`, background: ramp[i], borderRadius: 6, animationDelay: `${i * 120}ms` }} />
            </span>
            <span className="num" style={{ fontWeight: 600 }}>
              <CountUp value={d.value} /> <span className="muted small" style={{ fontWeight: 400 }}>{i > 0 && top ? `${Math.round((100 * d.value) / top)}%` : ""}</span>
            </span>
          </div>
        );
      })}
      <Tooltip tip={tip} />
    </div>
  );
}

const OUT_COL: Record<string, string> = {
  CONFIRMED: "var(--c-confirmed)", IN_PROGRESS: "var(--c-progress)", ESCALATED: "var(--c-escalated)",
  DECLINED: "var(--c-declined)", NO_RESPONSE: "var(--c-noresp)",
};
const OUT_LINK: Record<string, string> = {
  CONFIRMED: "/deals", IN_PROGRESS: "/follow-ups", ESCALATED: "/escalations", DECLINED: "/replies", NO_RESPONSE: "/follow-ups",
};

/** Outcome split: one segmented bar (2px gaps), legend with counts, click a segment to open its step. */
export function OutcomeBar({ data }: { data: { key: string; label: string; value: number }[] }) {
  const router = useRouter();
  const [tip, setTip] = useState<Tip>(null);
  const total = data.reduce((a, b) => a + b.value, 0);
  return (
    <div>
      <div style={{ display: "flex", gap: 2, height: 26, borderRadius: 8, overflow: "hidden", background: "var(--grid)" }}>
        {total > 0 && data.filter((d) => d.value > 0).map((d) => (
          <div
            key={d.key}
            role="link"
            tabIndex={0}
            aria-label={`${d.label}: ${d.value}`}
            onClick={() => router.push(OUT_LINK[d.key])}
            onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, lines: [[d.label, ""], ["Invites", String(d.value)], ["Share", Math.round((100 * d.value) / total) + "%"]] })}
            onMouseLeave={() => setTip(null)}
            className="bar-grow"
            style={{ width: `${(100 * d.value) / total}%`, background: OUT_COL[d.key], cursor: "pointer", minWidth: 4 }}
          />
        ))}
      </div>
      <div className="legend">
        {data.map((d) => (
          <a key={d.key} href={OUT_LINK[d.key]} onClick={(e) => { e.preventDefault(); router.push(OUT_LINK[d.key]); }} style={{ color: "var(--ink-2)" }}>
            <i style={{ background: OUT_COL[d.key] }} />{d.label} <b style={{ color: "var(--ink)" }}>{d.value}</b>
          </a>
        ))}
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}

/** 14-day activity: emails sent vs replies received, grouped columns on one count axis. */
export function ActivityBars({ data }: { data: { day: string; sent: number; replies: number }[] }) {
  const [tip, setTip] = useState<Tip>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 190, L = 30, B = 24, T = 8;
  const max = Math.max(4, ...data.map((d) => Math.max(d.sent, d.replies)));
  const nice = Math.ceil(max / 4) * 4;
  const plotW = W - L - 6, plotH = H - B - T;
  const slot = plotW / Math.max(1, data.length);
  const bw = Math.min(12, (slot - 8) / 2);
  const y = (v: number) => T + plotH - (plotH * v) / nice;
  const fmtDay = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const bar = (x: number, v: number, col: string) => {
    if (v <= 0) return null;
    const h = Math.max(2, (plotH * v) / nice);
    const r = Math.min(4, bw / 2, h);
    const yy = T + plotH - h;
    return <path className="col-grow" d={`M${x},${T + plotH} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${T + plotH} Z`} fill={col} />;
  };
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Emails sent and replies received per day, last 14 days">
        {[0, 1, 2, 3, 4].map((k) => {
          const v = (nice / 4) * k;
          return (
            <g key={k}>
              <line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
              <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--muted)">{v}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const x0 = L + i * slot;
          const cx = x0 + slot / 2;
          return (
            <g key={d.day}>
              {hover === i && <rect x={x0 + 1} y={T} width={slot - 2} height={plotH} fill="var(--accent-soft)" rx={6} />}
              {bar(cx - bw - 1, d.sent, "var(--c-sent)")}
              {bar(cx + 1, d.replies, "var(--c-replies)")}
              {(i % 2 === 1 || data.length <= 7) && <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--muted)">{fmtDay(d.day)}</text>}
              <rect
                x={x0} y={T} width={slot} height={plotH} fill="transparent"
                onMouseMove={(e) => { setHover(i); setTip({ x: e.clientX, y: e.clientY, lines: [[fmtDay(d.day), ""], ["Emails sent", String(d.sent)], ["Replies received", String(d.replies)]] }); }}
                onMouseLeave={() => { setHover(null); setTip(null); }}
              />
            </g>
          );
        })}
      </svg>
      <div className="legend">
        <span><i style={{ background: "var(--c-sent)" }} />Emails sent <b>{data.reduce((a, b) => a + b.sent, 0)}</b></span>
        <span><i style={{ background: "var(--c-replies)" }} />Replies received <b>{data.reduce((a, b) => a + b.replies, 0)}</b></span>
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}
