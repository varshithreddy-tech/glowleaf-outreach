import { handler, json, methodNotAllowed } from "@/lib/http";
import { dashboardData, type ModeFilter } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const m = new URL(req.url).searchParams.get("mode");
  const mode: ModeFilter = m === "live" || m === "test" ? m : "all";
  return json(await dashboardData(mode));
});

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
