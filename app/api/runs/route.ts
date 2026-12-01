import { handler, json, methodNotAllowed } from "@/lib/http";
import { listRuns } from "@/lib/runs";

export const dynamic = "force-dynamic";

export const GET = handler(async () => json({ runs: await listRuns(25) }));

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
