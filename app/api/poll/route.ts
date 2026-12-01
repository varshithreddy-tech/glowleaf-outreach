import { handler, json, err, methodNotAllowed, tokenOk } from "@/lib/http";
import { config } from "@/lib/config";
import { pollInbox } from "@/lib/inbound";
import { runAllTimers } from "@/lib/timers";
import { logEvent } from "@/lib/db";
import { after } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const poll = handler(async (req: Request) => {
  const url = new URL(req.url);
  const auth = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const provided = req.headers.get("x-cron-secret") || auth || url.searchParams.get("key");
  if (!tokenOk(provided, config.cronSecret)) {
    return err(401, "Missing or wrong CRON_SECRET (header x-cron-secret, Authorization: Bearer, or ?key=).");
  }
  // Default: answer the cron caller at once, then poll Gmail and run timers in the background
  // (after() keeps the function alive until the work finishes). ?wait=1 runs it inline and
  // returns the full result, for debugging.
  if (url.searchParams.get("wait") !== "1") {
    after(async () => {
      try {
        const inbox = await pollInbox();
        const timerChanges = await runAllTimers(50_000);
        await logEvent(null, null, "poll", { inbox: { ok: inbox.ok, stage: inbox.stage, handled: inbox.handled, error: inbox.error, ms: inbox.ms }, timer_changes: timerChanges });
      } catch (e) {
        await logEvent(null, null, "poll_error", { error: String((e as Error)?.message || e).slice(0, 300) });
      }
    });
    return json({ ok: true, queued: true, note: "Inbox check and timers are running now; add ?wait=1 to wait for the result." });
  }
  const inbox = await pollInbox();
  const timerChanges = await runAllTimers();
  return json({
    ok: true,
    inbox: {
      ok: inbox.ok,
      skipped: inbox.skipped,
      fetched: inbox.fetched,
      handled: inbox.handled,
      error: inbox.error,
      stage: inbox.stage,
      ms: inbox.ms,
      results: inbox.results.map((r) => ({ run_id: r.run_id, invite_id: r.invite_id, outcome: r.outcome, status: r.status })),
    },
    timer_changes: timerChanges,
  });
});

export { poll as GET, poll as POST };
const notAllowed = methodNotAllowed(["GET", "POST"]);
export { notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
