import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import { classifyReply } from "../lib/classify";
const ctx = { campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", offer: 10000 };
(async () => {
  for (const t of process.argv.slice(2)) {
    const s = Date.now();
    const r = await classifyReply(t, ctx);
    console.log(JSON.stringify(t), "=>", r.intent, r.fee, r.outOfScopeItems, r.topics, r.notes, Date.now() - s, "ms");
  }
})();
