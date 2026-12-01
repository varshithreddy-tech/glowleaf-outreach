"use client";
import { useEffect, useRef, useState } from "react";

interface RunItem {
  run_id: string;
  mode: string;
  status: string;
  file_name: string;
  created_at: string;
  completed_at: string | null;
  invites: number;
}

interface UploadResult {
  run_id?: string;
  status?: string;
  errors?: string[];
  warnings?: string[];
  error?: string;
  note?: string;
}

export default function Home() {
  const [mode, setMode] = useState<"live" | "test">("test");
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [runs, setRuns] = useState<RunItem[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function loadRuns() {
    try {
      const r = await fetch("/api/runs", { cache: "no-store" });
      const j = await r.json();
      setRuns(j.runs ?? []);
    } catch {}
  }
  useEffect(() => {
    loadRuns();
  }, []);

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
      loadRuns();
      if (j.run_id && j.status === "accepted") window.location.href = `/runs/${j.run_id}`;
    } catch (e) {
      setResult({ error: "Upload failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Upload a creator roster</h1>
      <div className="card">
        <div
          className={"drop" + (over ? " over" : "")}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
        >
          <div style={{ fontSize: 28 }}>⬆</div>
          <div>{file ? <b>{file.name}</b> : <>Drag and drop the roster <b>.xlsx</b> here, or click to choose</>}</div>
          <div className="small muted">Two sheets: Creators and Invitations (see the template).</div>
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            style={{ display: "none" }}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
          <div className="toggle" role="group" aria-label="Mode">
            <button className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>Live (real emails)</button>
            <button className={mode === "test" ? "on" : ""} onClick={() => setMode("test")}>Test mode</button>
          </div>
          <button className="btn" disabled={!file || busy} onClick={upload}>
            {busy ? "Uploading…" : mode === "live" ? "Upload and send offers" : "Upload (test mode)"}
          </button>
        </div>
        <p className="small muted" style={{ marginBottom: 0 }}>
          {mode === "live"
            ? "Live: offers are emailed to the creators in the file right away."
            : "Test mode: emails are recorded in the run's outbox only; nothing is actually sent."}
        </p>
        {result && (result.errors?.length || result.error) ? (
          <>
            <p style={{ marginBottom: 0 }}><b>The roster was rejected. No creators were contacted.</b></p>
            <ul className="errors">
              {(result.errors?.length ? result.errors : [result.error]).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
            {result.run_id && <a href={`/runs/${result.run_id}`}>Open run {result.run_id}</a>}
          </>
        ) : null}
      </div>

      <h2>Recent runs</h2>
      <div className="card tablewrap">
        {runs === null ? (
          <span className="muted">Loading…</span>
        ) : runs.length === 0 ? (
          <span className="muted">No runs yet.</span>
        ) : (
          <table>
            <thead>
              <tr><th>Run</th><th>File</th><th>Mode</th><th>Status</th><th>Invites</th><th>Uploaded</th></tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.run_id}>
                  <td><a href={`/runs/${r.run_id}`}>{r.run_id}</a></td>
                  <td>{r.file_name}</td>
                  <td><span className={"pill " + r.mode}>{r.mode}</span></td>
                  <td><span className={"pill " + (r.status === "rejected" ? "rejected" : r.completed_at ? "complete" : "")}>{r.status === "rejected" ? "rejected" : r.completed_at ? "complete" : "in progress"}</span></td>
                  <td>{r.invites}</td>
                  <td className="small">{new Date(r.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
