// UI helper for TEST-mode runs only: a simulated creator reply from the run page.
// Goes through the same handleInbound() as real mail. Live runs are refused.
import { handler, json, err, methodNotAllowed } from "@/lib/http";
import { getRun, sql } from "@/lib/db";
import { handleInbound } from "@/lib/inbound";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const run = await getRun(id);
  if (!run) return err(404, `Run ${id} not found.`);
  if (run.mode !== "test") return err(400, "Simulated replies are only available on TEST-mode runs.");
  let b: { invite_id?: string; body?: string };
  try {
    b = await req.json();
  } catch {
    return err(400, "Body must be JSON: {invite_id, body}.");
  }
  if (!b.invite_id || typeof b.body !== "string") return err(400, "invite_id and body are required.");
  const rows = (await sql()`
    SELECT i.invite_id, c.email FROM invites i JOIN creators c ON c.run_id = i.run_id AND c.creator_id = i.creator_id
    WHERE i.run_id = ${id} AND i.invite_id = ${b.invite_id}`) as { invite_id: string; email: string }[];
  if (!rows[0]) return err(404, `Invite ${b.invite_id} not found in this run.`);
  const r = await handleInbound({
    runId: id,
    from: rows[0].email,
    subject: `Re: [${rows[0].invite_id}] (simulated reply)`,
    body: b.body.slice(0, 50_000),
    source: "test",
  });
  const { httpStatus, ...rest } = r;
  if (httpStatus >= 400) return err(httpStatus, r.error || r.outcome);
  return json({ ok: true, ...rest });
});

const notAllowed = methodNotAllowed(["POST"]);
export { notAllowed as GET, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
