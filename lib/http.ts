import { NextResponse } from "next/server";
import { ensureSchema } from "./schema";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function err(status: number, message: string, extra: Record<string, unknown> = {}) {
  return json({ error: message, ...extra }, status);
}

/** Wrap a handler: schema ready, JSON errors, never an unhandled crash. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      await ensureSchema();
      return await fn(...args);
    } catch (e) {
      console.error(e);
      return err(500, "Internal error: " + String((e as Error)?.message || e).slice(0, 200));
    }
  };
}

export function methodNotAllowed(allowed: string[]) {
  return async () => err(405, `Method not allowed. Use ${allowed.join(" or ")}.`, { allowed });
}

export function tokenOk(provided: string | null | undefined, expected: string) {
  return !!expected && !!provided && provided === expected;
}
