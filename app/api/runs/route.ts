import { handler, json, methodNotAllowed } from "@/lib/http";
import { listRuns } from "@/lib/runs";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const includeEval = new URL(req.url).searchParams.get("include_eval") === "1";
  return json({ runs: await listRuns(25, includeEval) });
});

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
