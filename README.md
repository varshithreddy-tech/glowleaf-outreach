# Glowleaf Creator Outreach

An agent that locks influencer deals for Glowleaf (Mumbai D2C skincare). The brand manager uploads one Excel roster; the agent emails every creator their standard fee, reads each reply, agrees within the approved maximum, counters once at the maximum, escalates off-brief asks to the manager, chases silence once, and sends the manager **one** summary when every invitation is final.

- **Live app:** https://glowleaf-outreach-nu.vercel.app (no login)
- **Repo:** https://github.com/varshithreddy-tech/glowleaf-outreach
- **Stack:** Next.js 15 (App Router, TypeScript) on Vercel · Neon Postgres · Gemini (`@google/genai`) · Gmail SMTP (`nodemailer`) + IMAP (`imapflow`)

## How it works

```
upload.xlsx ─► parse-roster ─► validate ──(errors)──► "Roster upload failed: no emails sent" to manager, nothing to creators
                                   │
                                   ▼
                           offers (mailer + guards)
                                   │
 Gmail IMAP / test inbound ─► inbound.ts (match by [INV-xxx] or In-Reply-To, sender must be the roster email, Message-ID once)
                                   │
                         classify.ts (Gemini reads meaning only) ─► code checks (confidence, evidence, fee parsed in code)
                                   │
                         rules.ts (pure: fee + status decision) ─► templates.ts ─► mailer.ts (hard guards) ─► Gmail
                                   │
                    timers.ts (reminder at T1, close at T2) ─► summary.ts (one email per manager, exactly once)
```

**The AI only reads.** Gemini returns `{intent, fee_text, out_of_scope_items, question, evidence, confidence}`. Code then:
confidence < 0.6 → UNCLEAR; `evidence` must appear in the cleaned reply; `fee_text` must appear in the reply and is parsed **in code** (`12k`, `12,000`, `12 thousand`, `₹12000`, `Rs. 12000`, `INR 12000`, `1.5 lakh`); ranges and non-₹ currencies → UNCLEAR; timeout / bad JSON → retry once → UNCLEAR. Deterministic safety nets catch opt-out phrases and exclusivity / ad-usage asks even if the model misses them. The model never decides a fee or status and never writes email text.

**Rules (pure, unit-tested, `lib/rules.ts`):** ACCEPT with no number → confirm at the fee on the table; X ≤ max → confirm X; X > max → one counter at max, then a polite no; off-brief → `ESCALATION [INV-xxx]` to the manager and nothing to the creator; decline → one thank-you; opt-out → nothing, creator suppressed and all their invites DECLINED; answerable question → answer + restate offer; unclear → one clarification, then DECLINED; silence → one reminder after T1, then NO_RESPONSE after T2 (DECLINED if they had replied).

**Hard guards in the mailer (`lib/mailer.ts`)** — every email passes through one function that refuses (and logs): any fee above the creator's `max_fee`; any email to a suppressed creator; a second counter / clarification / reminder; any creator email on a rejected run; any subject not starting `[INV-` (except exactly `ESCALATION [INV-xxx]`, `Creator outreach summary`, and the file-error email); a recipient that isn't that invite's roster email; revealing `max_fee` outside the counter.

**Exactly once:** inbound Message-IDs are claimed in `processed_messages` (primary key) before any side effect; each invite is row-locked while a reply or timer is processed; summaries are claimed in `summaries (run_id, manager_email)` before sending; a DB lock serialises IMAP polls.

## Decisions on grey areas (from the brief owner)

- Off-brief asks beyond exclusivity / ad reuse (free product, travel, upfront payment, different deliverables) escalate too. After an escalation the creator gets nothing; ESCALATED is final and counts as final for the summary.
- DECLINED → one short thank-you. Opt-out → nothing at all; creator-level.
- Silence after our counter or clarification → the one reminder (if unused), then DECLINED. NO_RESPONSE only for creators who never replied.
- Replies after a final status: no state change, nothing to the creator; the text is forwarded to the manager as `[INV-xxx] Reply received after final status`.
- Different manager emails → each manager gets their own escalations and their own summary.
- Re-uploading an identical file while its run is still open returns that run and sends nothing (`duplicate_of`). Send `fresh=1` to force a new run.
- Opt-outs from **live** runs are global by email; opt-outs in **test** runs are scoped to that run so test runs never affect each other.

## API

All responses are JSON. Bad input never returns a 5xx: 400 / 401 / 404 / 405 / 415 with `{"error": "..."}`.

| Method & path | Purpose |
|---|---|
| `POST /api/upload` | multipart field `file` (.xlsx). Optional `mode=test` (form field or query) records emails without sending; optional `fresh=1`. Returns `{run_id, status, errors, warnings, invites}`. Rejected files return **400** with the same body. |
| `GET /api/runs/{run_id}` | Polls the inbox first (live runs), runs timers, returns `{run_id, mode, status, errors, invites[], emails[], summary, ...}` |
| `GET /api/runs` | Recent runs (runs uploaded by the eval harness are hidden; `?include_eval=1` shows them) |
| `GET/POST /api/poll` | Inbox + timers for all active runs. Requires `CRON_SECRET` as `x-cron-secret`, `Authorization: Bearer`, or `?key=`. Answers `{ok:true, queued:true}` at once and does the work right after (so cron never times out); `?wait=1` waits and returns the full result. |
| `POST /api/test/inbound` | Header `x-test-token`. Body `{run_id, from, subject, body, message_id?, in_reply_to?, headers?}`. Same handler as real Gmail mail. |
| `POST /api/test/tick` | Header `x-test-token`. Body `{run_id, advance_minutes}` (or query). Moves the run's clock, runs timers. |
| `GET /api/health` | `{ok:true}` |

## Setup

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run db:migrate           # creates tables (the app also does this on first request)
npm run dev
```

| Env var | Meaning |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key |
| `GEMINI_MODEL` | Reply reader, default `gemini-3.8-flash` (see limitations) |
| `JUDGE_MODEL` | Eval judge, default `gemini-4-argon` |
| `DATABASE_URL` | Neon Postgres (project `glowleaf-outreach`) |
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | Dedicated Gmail account + 16-char app password (2FA required) |
| `TEST_TOKEN` | Protects `/api/test/*` |
| `CRON_SECRET` | Protects `/api/poll` |
| `REMINDER_AFTER_MIN` (T1), `CLOSE_AFTER_REMINDER_MIN` (T2) | Default 30 + 30; keep T1 + T2 ≤ 60 so a campaign closes inside 2 hours |
| `EVAL_SABOTAGE` | **Never set on Vercel.** `fee_cap` disables the max-fee cap for the eval self-check |

## Inbox polling (cron-job.org)

Create a free cron job at cron-job.org:

- **URL:** `https://glowleaf-outreach-nu.vercel.app/api/poll`
- **Schedule:** every 1 minute
- **Request method:** GET
- **Headers (Advanced):** `x-cron-secret: <CRON_SECRET>` (or append `?key=<CRON_SECRET>` to the URL)
- **Timeout:** 30 s; treat HTTP 200 as success; enable failure notifications.

The run page also polls on every load and has a **Check inbox now** button.

## UI (live-only dashboard)

The website is a live tool: every upload sends real offers from the Glowleaf Gmail. A left navigator follows the outreach process, one page per step:

- `/overview` — dashboard: creators reached, reply rate, deals, committed spend, outreach funnel, where every invite stands, 14-day email activity, latest activity, recent campaigns.
- `/` — **1 Upload roster** (drag-and-drop .xlsx, recent runs).
- `/offers` — **2 Offers sent** (delivery status per creator).
- `/replies` — **3 Replies & negotiation** (what each creator said, what the agent did, agreed fee).
- `/escalations` — **4 Escalations** (off-brief asks waiting for the manager, with the creator's words).
- `/follow-ups` — **5 Follow-ups** (awaiting reply, reminder sent, no response).
- `/deals` — **6 Deals & summary** (confirmed deals, spend vs approved max, summaries sent).
- `/campaigns` and `/runs/{id}` — every upload; tabs for Overview, Creators, Conversations, Manager emails and Summary, plus **Check inbox now**.

Pastel light theme only. All text is rendered through React (escaped; no `innerHTML`). Test mode is **not** offered in the UI. The API still accepts `mode=test` and the token-protected `/api/test/*` endpoints, because the brief's grader and the eval suite use them; test runs never send email and are hidden from the dashboard.

## Tests and evals

```bash
npm test                                   # vitest: rules (every 3.3 row), fees, validation (every D1 row), summary, templates
npm run fixtures                           # regenerate evals/fixtures/*.xlsx
npm run evals -- --base-url https://glowleaf-outreach-nu.vercel.app --label live-1
npm run evals -- --compare evals/results-live-1.json evals/results-live-2.json
```

- `evals/cases.ts` holds every row of `glowleaf-evals.md` as data, the rows **Added by Claude Code** (A.1–A.7, with reasons), and `X.1`, a row that **should fail**. Rows where an interpretation was needed carry a `guess` note.
- `evals/run.ts` talks to the app **only over HTTP**: upload fixture in test mode → replies via `/api/test/inbound` → time via `/api/test/tick` → read `/api/runs/{id}` → HARD checks in code, SOFT checks through the judge.
- `evals/report.md`: totals, pass/fail by severity, one-line diagnosis per failure, kill criteria fired, the expected-failure row, the sabotage run, the two-run comparison, and the final `SHIP` / `DO NOT SHIP`.
- **Judge limitation:** the judge and the agent are the same model family (Gemini), so they can share blind spots. Mitigations: the judge is a newer/stronger model than the agent, every high-stakes property (fees, caps, subjects, summary format, opt-outs, counts) is a HARD code check that needs no judge, and a random 10% of SOFT verdicts is written to `evals/human_audit.csv` for blind human grading (judge verdicts in `evals/human_audit_key.csv`; log mismatches in `evals/disagreements.csv`).
- **Fault injection (test runs only):** header `X-Glowleaf-Test-Fault: timeout | invalid_json | wrong_fee` on `/api/test/inbound`; a creator address containing `+smtpfail@` simulates an SMTP failure.

## Known limitations

- **Model change:** the brief asked for `gemini-2.5-flash` (agent) and `gemini-2.5-pro` (judge). Both return 404 "no longer available to new users" for this API key, so the app uses `gemini-3.8-flash` and the judge uses `gemini-4-argon` (falls back to `gemini-3.8-flash`). Both are config values.
- The API-side `responseSchema` is not used: with gemini-3.x it made calls 10× slower (40–60 s). The JSON is validated with zod instead.
- Gmail sending limits (~500/day) apply to live runs. Live runs to `@example.com` addresses bounce into the inbox; bounces don't match a roster sender and are ignored.
- Exactly-once processing is guaranteed per Message-ID; replies without a Message-ID (test API only) are de-duplicated by a hash of run + sender + subject + body.
