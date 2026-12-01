import "dotenv/config";
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
import { sql } from "../lib/db";
import { schemaStatements } from "../lib/schema";

(async () => {
  for (const s of schemaStatements()) await sql().query(s);
  const t = await sql()`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`;
  console.log("tables:", t.map((r) => (r as { table_name: string }).table_name).join(", "));
})();
