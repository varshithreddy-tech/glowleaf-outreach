import { json, methodNotAllowed } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ ok: true });
}

const notAllowed = methodNotAllowed(["GET"]);
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
