// UI helper for TEST-mode runs only: move the run's clock forward and run the timers.
import { handler, json, err, methodNotAllowed } from "@/lib/http";
import { getRun } from "@/lib/db";
import { advanceClock } from "@/lib/runs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const run = await getRun(id);
  if (!run) return err(404, `Run ${id} not found.`);
  if (run.mode !== "test") return err(400, "Fast-forward is only available on TEST-mode runs.");
  if (run.status !== "accepted") return err(400, "This run was rejected.");
  let minutes = 30;
  try {
    const b = await req.json();
    if (Number.isFinite(Number(b?.minutes))) minutes = Math.max(0, Math.min(600, Number(b.minutes)));
  } catch {}
  await advanceClock(run, minutes);
  return json({ ok: true, advanced_minutes: minutes });
});

const notAllowed = methodNotAllowed(["POST"]);
export { notAllowed as GET, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
