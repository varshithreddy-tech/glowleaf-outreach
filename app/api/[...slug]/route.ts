import { err } from "@/lib/http";

export const dynamic = "force-dynamic";

async function notFound() {
  return err(404, "Unknown API endpoint.");
}

export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
