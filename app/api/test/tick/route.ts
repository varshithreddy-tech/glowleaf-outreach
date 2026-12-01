import { handler, json, err, methodNotAllowed, tokenOk } from "@/lib/http";
import { config } from "@/lib/config";
import { getRun } from "@/lib/db";
import { advanceClock, runView } from "@/lib/runs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = handler(async (req: Request) => {
  if (!tokenOk(req.headers.get("x-test-token"), config.testToken)) return err(401, "Missing or wrong x-test-token.");
  const url = new URL(req.url);
  let body: Record<string, unknown> = {};
  const text = await req.text();
  if (text.trim()) {
    try {
      body = JSON.parse(text);
    } catch {
      return err(400, "Body must be JSON: {run_id, advance_minutes}.");
    }
  }
  const runId = String(body.run_id ?? url.searchParams.get("run_id") ?? "");
  const rawMin = body.advance_minutes ?? url.searchParams.get("advance_minutes");
  const minutes = Number(rawMin);
  if (!runId) return err(400, "run_id is required.");
  if (rawMin === undefined || rawMin === null || rawMin === "" || !Number.isFinite(minutes) || minutes < 0 || minutes > 100000) {
    return err(400, "advance_minutes must be a number between 0 and 100000.");
  }
  const run = await getRun(runId);
  if (!run) return err(404, `Run ${runId} not found.`);
  if (run.status !== "accepted") return err(400, `Run ${runId} was rejected; there is nothing to advance.`);
  await advanceClock(run, minutes);
  const view = await runView(runId, { poll: false });
  return json({ ok: true, advanced_minutes: minutes, run: view });
});

const notAllowed = methodNotAllowed(["POST"]);
export { notAllowed as GET, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
