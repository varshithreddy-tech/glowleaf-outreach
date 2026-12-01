// LLM-as-judge for SOFT rows. Gemini only, temperature 0, strict JSON verdict.
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const Verdict = z.object({
  checks: z.array(z.object({ point: z.number(), pass: z.boolean(), why: z.string() })),
  pass: z.boolean(),
});
export type Verdict = z.infer<typeof Verdict> & { model: string; error?: string };

const PROMPT = `You are a strict QA judge for emails sent by a brand's creator-outreach system.
You get (1) the email(s) or decision under review and (2) a numbered checklist.
For EACH checklist point decide pass/fail using only the text shown. Be strict but literal: a point passes only if the text clearly satisfies it.
Return ONLY JSON: {"checks":[{"point":1,"pass":true,"why":"short reason"}],"pass":true}
"pass" at the top level is true only if every point passes.`;

export async function judge(apiKey: string, models: string[], target: string, points: string[]): Promise<Verdict> {
  const ai = new GoogleGenAI({ apiKey });
  const user = `CHECKLIST:\n${points.map((p, i) => `${i + 1}. ${p}`).join("\n")}\n\nUNDER REVIEW:\n<<<\n${target || "(nothing was sent)"}\n>>>`;
  let lastErr = "";
  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: user }] }],
          config: { systemInstruction: PROMPT, temperature: 0, responseMimeType: "application/json" },
        });
        const parsed = Verdict.safeParse(JSON.parse((res.text ?? "").replace(/^```(?:json)?|```$/g, "").trim()));
        if (parsed.success) {
          const v = parsed.data;
          // Top-level pass must agree with the per-point verdicts.
          return { ...v, pass: v.checks.length === points.length && v.checks.every((c) => c.pass), model };
        }
        lastErr = "invalid judge JSON";
      } catch (e) {
        lastErr = String((e as Error)?.message || e).slice(0, 200);
      }
    }
  }
  return { checks: [], pass: false, model: models.join("|"), error: `judge failed: ${lastErr}` };
}
