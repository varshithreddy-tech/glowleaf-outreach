import { handler, json, err, methodNotAllowed } from "@/lib/http";
import { stageInvites, STAGES, type Stage } from "@/lib/pipeline";
import type { ModeFilter } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const url = new URL(req.url);
  const stage = url.searchParams.get("stage") as Stage;
  if (!STAGES.includes(stage)) return err(400, `stage must be one of: ${STAGES.join(", ")}`);
  const m = url.searchParams.get("mode");
  const mode: ModeFilter = m === "live" || m === "test" ? m : "all";
  return json({ stage, mode, invites: await stageInvites(stage, mode) });
});

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
