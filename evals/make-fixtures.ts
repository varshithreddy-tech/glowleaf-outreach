// npm run fixtures — writes evals/fixtures/*.xlsx
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import fs from "node:fs";
import path from "node:path";

(async () => {
  const { fixtureSpecs, buildXlsx, MANAGER } = await import("./fixtures-spec");
  const dir = path.join(process.cwd(), "evals", "fixtures");
  fs.mkdirSync(dir, { recursive: true });
  for (const spec of fixtureSpecs()) {
    fs.writeFileSync(path.join(dir, spec.file), await buildXlsx(spec));
    console.log("wrote", spec.file, "-", spec.why);
  }
  console.log("manager_email =", MANAGER === "glowleaf.manager@example.com" ? "placeholder (GMAIL_ADDRESS not set)" : "GMAIL_ADDRESS");
})();
