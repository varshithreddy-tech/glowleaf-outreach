import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import { GoogleGenAI } from "@google/genai";
(async () => {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const pager = await ai.models.list();
  const names: string[] = [];
  for await (const m of pager) if ((m.supportedActions ?? []).includes("generateContent")) names.push(m.name!.replace("models/", ""));
  console.log(names.filter((n) => /gemini/.test(n)).join("\n"));
  for (const m of process.argv.slice(2)) {
    try { const r = await ai.models.generateContent({ model: m, contents: "Say ok", config: { temperature: 0 } }); console.log("TRY", m, "->", (r.text || "").trim().slice(0, 20)); }
    catch (e) { console.log("TRY", m, "-> ERR", String((e as Error).message).slice(0, 160)); }
  }
})();
