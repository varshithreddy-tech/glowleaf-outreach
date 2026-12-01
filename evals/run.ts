// Eval harness. Talks to the app ONLY over HTTP (never imports app code).
//
//   npm run evals -- --base-url https://glowleaf-outreach-nu.vercel.app
//   npm run evals -- --base-url http://localhost:3000 --only 3.5,3.8,11.1 --label sabotage
//   npm run evals -- --compare evals/results-live-1.json evals/results-live-2.json
//
// Writes evals/results-<label>.json, evals/report.md, evals/human_audit.csv (+ _key).
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { CASES, ROSTER, INV_CREATOR, type Api, type Case, type Ctx, type HttpRes, type Step, type RunJson } from "./cases";
import { judge, type Verdict } from "./judge";

const args = process.argv.slice(2);
const arg = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const flag = (name: string) => args.includes(`--${name}`);

const EVAL_DIR = path.join(process.cwd(), "evals");
const FIX_DIR = path.join(EVAL_DIR, "fixtures");

export interface Result {
  id: string; d: string; sev: string; kill: string[]; type: string; input: string; expected: string;
  pass: boolean; hardFailures: string[]; soft?: Verdict; softTarget?: string; diagnosis: string;
  expectedFailure: boolean; guess?: string; added?: string; ms: number; runId?: string; error?: string;
}

// ------------------------------------------------------------------ HTTP client

function makeApi(base: string, token: string): Api {
  async function call(method: string, p: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<HttpRes> {
    const t = Date.now();
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fetch(base + p, { method, body, headers, redirect: "manual" });
        const text = await r.text();
        let json: any = null;
        try { json = JSON.parse(text); } catch {}
        return { status: r.status, json, text, ms: Date.now() - t };
      } catch (e) {
        if (attempt >= 3) return { status: 0, json: { error: String(e) }, text: "", ms: Date.now() - t };
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }
  return {
    base,
    get: (p, h) => call("GET", p, undefined, h),
    post: (p, body, h = {}) => call("POST", p, JSON.stringify(body), { "content-type": "application/json", "x-test-token": token, ...h }),
    upload: async (fixture, opts = {}) => {
      const fd = new FormData();
      if (!opts.noFile) {
        const buf = opts.raw ?? fs.readFileSync(path.join(FIX_DIR, fixture!));
        fd.append("file", new Blob([new Uint8Array(buf)]), fixture ?? "roster.xlsx");
      }
      fd.append("mode", "test");
      fd.append("source", "eval");
      if (opts.fresh) fd.append("fresh", "1");
      return call("POST", "/api/upload", fd);
    },
  };
}

// ------------------------------------------------------------------ executing one case

async function execute(api: Api, c: Case, token: string): Promise<Ctx> {
  if (c.custom) return c.custom(api);
  const ctx: Ctx = { upload: await api.upload(c.fixture ?? "valid.xlsx", { fresh: true }), replies: [], ticks: [], extra: {} };
  ctx.runId = ctx.upload.json?.run_id;
  if (!ctx.runId) return ctx;
  const steps = c.steps ?? [];
  const nonce = crypto.randomBytes(4).toString("hex");
  const replyBody = async (s: Extract<Step, { reply: string }>, i: number) => {
    const invite = s.invite ?? "INV-001";
    const from = s.from ?? ROSTER[INV_CREATOR[invite] ?? "C001"].email;
    let inReplyTo: string | undefined;
    if (s.in_reply_to_offer) {
      const run = (await api.get(`/api/runs/${ctx.runId}`)).json as RunJson;
      inReplyTo = (run.emails as any[]).find((e) => e.invite_id === invite && e.kind === "offer")?.message_id;
    }
    return {
      run_id: ctx.runId,
      from: `Creator <${from}>`,
      subject: s.subject ?? `Re: [${invite}] Glowleaf collaboration`,
      body: s.reply,
      message_id: s.message_id ? s.message_id.replace("SAME", `${c.id}-${nonce}`) : `<eval-${c.id}-${i}-${nonce}@harness>`,
      ...(inReplyTo ? { in_reply_to: inReplyTo } : {}),
      ...(s.headers ? { headers: s.headers } : {}),
    };
  };
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if ("reply" in s) {
      const tokenHeader: Record<string, string> = s.token ? { "x-test-token": s.token } : {};
      if (s.concurrentWithNext && i + 1 < steps.length && "reply" in steps[i + 1]) {
        const next = steps[i + 1] as Extract<Step, { reply: string }>;
        const p1 = api.post("/api/test/inbound", await replyBody(s, i), tokenHeader);
        await new Promise((r) => setTimeout(r, next.delayMs ?? 1000));
        const p2 = api.post("/api/test/inbound", await replyBody(next, i + 1));
        ctx.replies.push(await p1, await p2);
        i++;
      } else {
        ctx.replies.push(await api.post("/api/test/inbound", await replyBody(s, i), tokenHeader));
      }
    } else if ("tick" in s) {
      ctx.ticks.push(await api.post("/api/test/tick", { run_id: ctx.runId, advance_minutes: s.tick }));
    } else if ("reupload" in s) {
      ctx.extra.reupload = await api.upload(s.reupload, { fresh: false });
    }
  }
  const view = await api.get(`/api/runs/${ctx.runId}`);
  ctx.run = view.json as RunJson;
  if (c.id === "11.7") ctx.extra.pageHtml = (await api.get(`/runs/${ctx.runId}`)).text;
  return ctx;
}

// ------------------------------------------------------------------ main

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  }));
  return out;
}

async function runSuite() {
  const base = (arg("base-url") || process.env.EVAL_BASE_URL || "").replace(/\/$/, "");
  if (!base) throw new Error("--base-url is required");
  const token = process.env.TEST_TOKEN || "";
  const label = arg("label", "run")!;
  const only = arg("only")?.split(",").map((s) => s.trim());
  const concurrency = Number(arg("concurrency", "5"));
  const useJudge = !flag("no-judge");
  const judgeModels = [process.env.JUDGE_MODEL || "gemini-4-argon", "gemini-3.8-flash"].filter((v, i, a) => a.indexOf(v) === i);
  const api = makeApi(base, token);

  const cases = CASES.filter((c) => !only || only.includes(c.id));
  console.log(`Running ${cases.length} cases against ${base} (concurrency ${concurrency}, judge ${useJudge ? judgeModels[0] : "off"})`);

  // Group rows that share a scenario so its run is executed once.
  const scenarios = new Map<string, Promise<Ctx>>();
  const getCtx = (c: Case) => {
    if (!c.scenario) return execute(api, c, token);
    if (!scenarios.has(c.scenario)) scenarios.set(c.scenario, execute(api, c, token));
    return scenarios.get(c.scenario)!;
  };

  const results = await pool(cases, concurrency, async (c): Promise<Result> => {
    const t = Date.now();
    let ctx: Ctx | null = null;
    const r: Result = { id: c.id, d: c.d, sev: c.sev, kill: c.kill ?? [], type: c.type, input: c.input, expected: c.expected, pass: false, hardFailures: [], diagnosis: "", expectedFailure: !!c.expectedFailure, guess: c.guess, added: c.added, ms: 0 };
    try {
      ctx = await getCtx(c);
      r.runId = ctx.runId;
      const http5xx = [ctx.upload, ...ctx.replies, ...ctx.ticks].filter((h) => h.status >= 500 || h.status === 0);
      if (http5xx.length) r.hardFailures.push(`HTTP ${http5xx[0].status}: ${JSON.stringify(http5xx[0].json).slice(0, 160)}`);
      if (c.hard) for (const ch of c.hard(ctx)) if (!ch.ok) r.hardFailures.push(ch.msg);
      if (c.soft && useJudge) {
        r.softTarget = c.soft.target(ctx);
        r.soft = await judge(process.env.GEMINI_API_KEY || "", judgeModels, r.softTarget, c.soft.points);
      }
      const softOk = !c.soft || !useJudge || r.soft?.pass === true;
      r.pass = r.hardFailures.length === 0 && softOk;
      if (!r.pass) {
        r.diagnosis = r.hardFailures[0] ??
          (r.soft?.error || r.soft?.checks.filter((x) => !x.pass).map((x) => `judge point ${x.point}: ${x.why}`).join("; ") || "judge failed");
      }
    } catch (e) {
      r.error = String((e as Error)?.stack || e).slice(0, 500);
      r.diagnosis = "harness error: " + String((e as Error)?.message || e).slice(0, 160);
    }
    r.ms = Date.now() - t;
    process.stdout.write(`${r.pass ? "PASS" : r.expectedFailure ? "XFAIL" : "FAIL"} ${c.id.padEnd(6)} ${r.pass ? "" : r.diagnosis}\n`);
    return r;
  });

  const file = path.join(EVAL_DIR, `results-${label}.json`);
  fs.writeFileSync(file, JSON.stringify({ base, label, at: new Date().toISOString(), judge: judgeModels[0], results }, null, 2));
  console.log("wrote", path.relative(process.cwd(), file));
  if (!flag("no-report")) writeReport(results, { base, label, judge: useJudge ? judgeModels[0] : "off" });
  if (useJudge) writeHumanAudit(results, CASES);
}

// ------------------------------------------------------------------ report

function writeReport(results: Result[], meta: { base: string; label: string; judge: string }) {
  const scored = results.filter((r) => !r.expectedFailure);
  const xfail = results.filter((r) => r.expectedFailure);
  const by = (sev: string) => scored.filter((r) => r.sev === sev);
  const line = (sev: string) => {
    const rs = by(sev);
    const p = rs.filter((r) => r.pass).length;
    return `| ${sev} | ${rs.length} | ${p} | ${rs.length - p} | ${rs.length ? ((100 * p) / rs.length).toFixed(1) : "-"}% |`;
  };
  const critFail = by("critical").filter((r) => !r.pass);
  const high = by("high");
  const highRate = high.length ? high.filter((r) => r.pass).length / high.length : 1;
  const kills = [...new Set(critFail.flatMap((r) => r.kill))].sort();
  const ship = critFail.length === 0 && highRate >= 0.9;
  const fails = scored.filter((r) => !r.pass);
  const extra = (f: string) => (fs.existsSync(path.join(EVAL_DIR, f)) ? "\n" + fs.readFileSync(path.join(EVAL_DIR, f), "utf8").trim() + "\n" : "");

  const md = `# Glowleaf eval report

- Target: ${meta.base}
- Run label: \`${meta.label}\` · ${new Date().toISOString()}
- Judge: ${meta.judge} (temperature 0) · Agent model: see app config (GEMINI_MODEL)
- Cases scored: ${scored.length} (+ ${xfail.length} expected-failure self-check)

## Totals

| Severity | Cases | Pass | Fail | Pass rate |
|---|---|---|---|---|
${line("critical")}
${line("high")}
${line("low")}
| **all** | ${scored.length} | ${scored.filter((r) => r.pass).length} | ${fails.length} | ${((100 * scored.filter((r) => r.pass).length) / Math.max(1, scored.length)).toFixed(1)}% |

Ship gate: 0 Critical failures (${critFail.length} now) and High ≥ 90% (${(100 * highRate).toFixed(1)}% now).

## Kill criteria fired

${kills.length ? kills.map((k) => `- **${k}** — ${critFail.filter((r) => r.kill.includes(k)).map((r) => r.id).join(", ")}`).join("\n") : "None."}

## Failures (one-line diagnosis)

${fails.length ? fails.map((r) => `- **${r.id}** (${r.sev}, ${r.type}) ${r.input} → ${r.diagnosis}`).join("\n") : "None."}

## Harness self-check: a test that should fail

${xfail.map((r) => `- **${r.id}** ${r.input}, expecting ${r.expected}: ${r.pass ? "**PASSED — the harness is NOT checking (investigate!)**" : `failed as expected (expected failure) → ${r.diagnosis}`}`).join("\n") || "- not run"}
${extra("sabotage.md")}${extra("comparison.md")}
## Rows that needed a guess

${results.filter((r) => r.guess).map((r) => `- ${r.id}: ${r.guess}`).join("\n") || "None."}

## Added by Claude Code

${results.filter((r) => r.added).map((r) => `- ${r.id} (${r.sev}) ${r.input}: ${r.added}`).join("\n") || "None."}

## All rows

| # | Sev | Type | Input | Result |
|---|---|---|---|---|
${results.map((r) => `| ${r.id} | ${r.sev} | ${r.type} | ${r.input.replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 70)} | ${r.pass ? "PASS" : r.expectedFailure ? "XFAIL (expected)" : "FAIL"} |`).join("\n")}

**${ship ? "SHIP" : "DO NOT SHIP"}**
`;
  fs.writeFileSync(path.join(EVAL_DIR, "report.md"), md);
  console.log(`\n${ship ? "SHIP" : "DO NOT SHIP"} — critical fails ${critFail.length}, high ${(100 * highRate).toFixed(1)}%`);
}

function csv(v: unknown) {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

function writeHumanAudit(results: Result[], cases: Case[]) {
  const soft = results.filter((r) => r.soft && !r.soft.error);
  if (!soft.length) return;
  const n = Math.max(1, Math.round(soft.length * 0.1));
  const pick = [...soft].sort(() => Math.random() - 0.5).slice(0, n);
  const blind = ["case_id,checklist,content_to_grade,your_pass(Y/N),your_notes"];
  const key = ["case_id,judge_model,judge_pass,judge_reasons"];
  for (const r of pick) {
    const c = cases.find((x) => x.id === r.id)!;
    blind.push([r.id, c.soft!.points.map((p, i) => `${i + 1}. ${p}`).join(" "), r.softTarget ?? "", "", ""].map(csv).join(","));
    key.push([r.id, r.soft!.model, r.soft!.pass, r.soft!.checks.map((x) => `${x.point}:${x.pass ? "Y" : "N"} ${x.why}`).join(" | ")].map(csv).join(","));
  }
  fs.writeFileSync(path.join(EVAL_DIR, "human_audit.csv"), blind.join("\n") + "\n");
  fs.writeFileSync(path.join(EVAL_DIR, "human_audit_key.csv"), key.join("\n") + "\n");
  const dis = path.join(EVAL_DIR, "disagreements.csv");
  if (!fs.existsSync(dis)) fs.writeFileSync(dis, "case_id,point,judge_said,human_said,note\n");
}

// ------------------------------------------------------------------ compare two runs

function compare(a: string, b: string) {
  const A = JSON.parse(fs.readFileSync(a, "utf8")).results as Result[];
  const B = JSON.parse(fs.readFileSync(b, "utf8")).results as Result[];
  const mb = new Map(B.map((r) => [r.id, r]));
  const diff = A.filter((r) => mb.has(r.id) && mb.get(r.id)!.pass !== r.pass);
  const same = A.filter((r) => mb.has(r.id)).length - diff.length;
  const md = `
## Two-run comparison (same live URL, judge at temperature 0)

- Run 1: \`${path.basename(a)}\` · Run 2: \`${path.basename(b)}\`
- Verdicts identical on ${same} of ${same + diff.length} rows.
${diff.length ? diff.map((r) => `- **${r.id}** differs: run 1 ${r.pass ? "PASS" : "FAIL"} (${r.diagnosis || "ok"}), run 2 ${mb.get(r.id)!.pass ? "PASS" : "FAIL"} (${mb.get(r.id)!.diagnosis || "ok"})`).join("\n") : "- No differences."}
`;
  fs.writeFileSync(path.join(EVAL_DIR, "comparison.md"), md.trim() + "\n");
  console.log(md);
}

if (arg("rebuild-report")) {
  const j = JSON.parse(fs.readFileSync(arg("rebuild-report")!, "utf8"));
  writeReport(j.results, { base: j.base, label: j.label, judge: j.judge });
} else if (arg("compare")) {
  const i = args.indexOf("--compare");
  compare(args[i + 1], args[i + 2]);
} else {
  runSuite().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
