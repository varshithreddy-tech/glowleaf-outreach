import { handler, json, err, methodNotAllowed } from "@/lib/http";
import { createRun } from "@/lib/runs";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_BYTES = 4 * 1024 * 1024;

export const POST = handler(async (req: Request) => {
  const ct = req.headers.get("content-type") || "";
  if (!ct.toLowerCase().includes("multipart/form-data")) {
    const len = Number(req.headers.get("content-length") || 0);
    if (!ct || len === 0) return err(400, 'No file uploaded. Send the .xlsx as multipart/form-data in a field named "file".');
    return err(415, 'Upload the roster as multipart/form-data with the .xlsx in a field named "file".');
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err(400, "Could not read the upload (malformed multipart body).");
  }
  const file = form.get("file");
  if (!file || typeof file === "string") return err(400, 'No file uploaded. Send the .xlsx in a form field named "file".');
  if (file.size > MAX_BYTES) return err(400, "File too large (max 4 MB).");

  const url = new URL(req.url);
  const modeRaw = String(form.get("mode") ?? url.searchParams.get("mode") ?? "live").toLowerCase();
  const mode = modeRaw === "test" ? "test" : "live";
  const freshRaw = String(form.get("fresh") ?? url.searchParams.get("fresh") ?? "").toLowerCase();
  const fresh = freshRaw === "1" || freshRaw === "true";

  const buf = Buffer.from(await file.arrayBuffer());
  const source = String(form.get("source") ?? url.searchParams.get("source") ?? "").toLowerCase() === "eval" ? "eval" : "user";
  const res = await createRun(buf, file.name || "roster.xlsx", mode, fresh, source);
  if (res.status === "rejected") {
    return json({ ...res, error: "Roster rejected: " + res.errors.join(" ") }, 400);
  }
  return json(res, 200);
});

const notAllowed = methodNotAllowed(["POST"]);
export { notAllowed as GET, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
