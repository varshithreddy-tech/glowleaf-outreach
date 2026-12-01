import { handler, json, err, methodNotAllowed } from "@/lib/http";
import { runView } from "@/lib/runs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return err(404, `Run ${id} not found.`);
  const view = await runView(id);
  if (!view) return err(404, `Run ${id} not found.`);
  return json(view);
});

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
