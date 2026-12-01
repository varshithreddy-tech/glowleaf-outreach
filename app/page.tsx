"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp, STEPS } from "./components/shell";
import { Icon } from "./components/icons";
import { OutcomeProgress, ago, Empty } from "./components/ui";

interface UploadResult { run_id?: string; status?: string; errors?: string[]; warnings?: string[]; error?: string; note?: string; invites?: unknown[] }

export default function UploadStep() {
  const router = useRouter();
  const { dash, refresh } = useApp();
  const mode = "live";
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", mode);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j: UploadResult = await r.json();
      setResult(j);
      refresh();
      if (j.run_id && j.status === "accepted") router.push(`/runs/${j.run_id}`);
    } catch (e) {
      setResult({ error: "Upload failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="lead">Upload the campaign roster (two tabs: <b>Creators</b> and <b>Invitations</b>). Every row is checked first; if anything is wrong, nobody is emailed and you get the list of fixes.</p>

      <div className="grid g3">
        <div className="card span2">
          <h3>Add the roster</h3>
          <div className="sub">.xlsx only, up to 4 MB.</div>
          <div
            className={"drop" + (over ? " over" : "")}
            role="button"
            tabIndex={0}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
          >
            <span className="up"><Icon name="upload" size={24} /></span>
            <div style={{ marginTop: 6 }}>{file ? <b>{file.name}</b> : <>Drag and drop the roster <b>.xlsx</b> here, or click to choose</>}</div>
            <div className="small muted">Two sheets: Creators and Invitations (see the template).</div>
            <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{ display: "none" }} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 14, flexWrap: "wrap" }}>
            <span className="small muted"><Icon name="mail" size={13} /> Offers are emailed to every creator in the file as soon as you upload. Check the email addresses first.</span>
            <span style={{ display: "flex", gap: 8 }}>
              {file && <button className="btn ghost" onClick={() => { setFile(null); setResult(null); }}>Clear</button>}
              <button className="btn" disabled={!file || busy} onClick={upload}>
                {busy ? "Uploading…" : "Upload and send offers"}
                <span className="chip"><Icon name={busy ? "refresh" : "arrow"} size={13} /></span>
              </button>
            </span>
          </div>

          {result && (result.errors?.length || result.error) ? (
            <>
              <p style={{ marginBottom: 0, color: "var(--rose-ink)" }}><b>The roster was rejected. No creators were contacted.</b></p>
              <ul className="errors">{(result.errors?.length ? result.errors : [result.error]).map((e, i) => <li key={i}>{e}</li>)}</ul>
              {result.run_id && <Link href={`/runs/${result.run_id}`} className="btn ghost sm">Open rejected upload <Icon name="arrow" size={14} /></Link>}
            </>
          ) : null}
        </div>

        <div className="card">
          <h3>What happens next</h3>
          <div className="sub">Each step has its own page in the left menu.</div>
          {STEPS.slice(1).map((s) => (
            <Link key={s.href} href={s.href} style={{ display: "flex", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--line)", color: "var(--ink)", textDecoration: "none" }}>
              <span className="pill t-slate" style={{ width: 26, justifyContent: "center", padding: 0, height: 26 }}>{s.n}</span>
              <span><b style={{ fontSize: 13 }}>{s.label}</b>
                <span className="small muted" style={{ display: "block" }}>
                  {s.n === 2 && "Each creator gets their standard fee, by email."}
                  {s.n === 3 && "Replies are read; fees agreed up to the max, one counter."}
                  {s.n === 4 && "Exclusivity, ad usage or off-brief asks go to the manager."}
                  {s.n === 5 && "One reminder after 30 min, closed after 30 more."}
                  {s.n === 6 && "One summary email when every invite is final."}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div><h3>Recent runs</h3><div className="sub">Your latest uploads. Click one to follow it.</div></div>
          <Link href="/campaigns" className="btn ghost sm">All campaigns <Icon name="arrow" size={14} /></Link>
        </div>
        {!dash ? <div className="empty">Loading…</div> : dash.campaigns.length === 0 ? <Empty title="No runs yet">Your uploads will appear here.</Empty> : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Run</th><th>File</th><th style={{ width: "34%" }}>Progress</th><th>Invites</th><th>Uploaded</th></tr></thead>
              <tbody>
                {dash.campaigns.slice(0, 6).map((r) => (
                  <tr key={r.run_id} className="click" onClick={() => router.push(`/runs/${r.run_id}`)}>
                    <td><Link href={`/runs/${r.run_id}`} onClick={(e) => e.stopPropagation()}>{r.run_id}</Link></td>
                    <td>{r.file_name}</td>
                    <td>{r.run_status === "rejected" ? <span className="pill t-rose">Rejected</span> : <OutcomeProgress c={r} />}</td>
                    <td>{r.invites}</td>
                    <td className="small muted">{ago(r.created_at)}</td>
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
