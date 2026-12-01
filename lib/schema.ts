import fs from "node:fs";
import path from "node:path";
import { sql } from "./db";

let ready: Promise<void> | null = null;

export function schemaStatements(): string[] {
  const file = path.join(process.cwd(), "db", "schema.sql");
  const text = fs.readFileSync(file, "utf8").replace(/--[^\n]*/g, "");
  return text.split(";").map((s) => s.trim()).filter(Boolean);
}

/** Create tables if missing (idempotent). Runs once per server instance. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const done = (await sql()`SELECT to_regclass('public.kv') AS t`) as { t: string | null }[];
      if (done[0]?.t) return;
      for (const s of schemaStatements()) await sql().query(s);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
