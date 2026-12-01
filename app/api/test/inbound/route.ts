import { z } from "zod";
import { handler, json, err, methodNotAllowed, tokenOk } from "@/lib/http";
import { config } from "@/lib/config";
import { handleInbound } from "@/lib/inbound";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z.object({
  run_id: z.string().min(1),
  from: z.string().min(1),
  subject: z.string(),
  body: z.string(),
  message_id: z.string().optional().nullable(),
  in_reply_to: z.string().optional().nullable(),
  references: z.array(z.string()).optional(),
  headers: z.record(z.string(), z.any()).optional(),
});

export const POST = handler(async (req: Request) => {
  if (!tokenOk(req.headers.get("x-test-token"), config.testToken)) return err(401, "Missing or wrong x-test-token.");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return err(400, "Body must be JSON: {run_id, from, subject, body, message_id?, headers?}.");
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return err(400, "Invalid body: " + parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  }
  const b = parsed.data;
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.headers ?? {})) headers[k] = String(v);
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const r = await handleInbound({
    runId: b.run_id,
    from: b.from,
    subject: b.subject,
    body: b.body,
    messageId: b.message_id ?? lower["message-id"] ?? null,
    inReplyTo: b.in_reply_to ?? lower["in-reply-to"] ?? null,
    references: b.references ?? (lower["references"] ? lower["references"].split(/\s+/).filter(Boolean) : []),
    headers,
    source: "test",
  });
  const { httpStatus, ...rest } = r;
  if (httpStatus >= 400) return err(httpStatus, r.error || r.outcome, { processed: false, outcome: r.outcome });
  return json({ ok: true, ...rest });
});

const notAllowed = methodNotAllowed(["POST"]);
export { notAllowed as GET, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
