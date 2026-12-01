// Central config. Every value comes from env so Vercel and local runs share one code path.

function num(name: string, def: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : def;
}

export const config = {
  get geminiApiKey() { return process.env.GEMINI_API_KEY || ""; },
  get geminiModel() { return process.env.GEMINI_MODEL || "gemini-3.8-flash"; },
  get databaseUrl() { return process.env.DATABASE_URL || ""; },
  get gmailAddress() { return (process.env.GMAIL_ADDRESS || "").trim().toLowerCase(); },
  get gmailAppPassword() { return (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, ""); },
  get testToken() { return process.env.TEST_TOKEN || ""; },
  get cronSecret() { return process.env.CRON_SECRET || ""; },
  /** T1: minutes of silence after our last email before the one reminder. */
  get reminderAfterMin() { return num("REMINDER_AFTER_MIN", 30); },
  /** T2: minutes of silence after the reminder before the invite is closed. */
  get closeAfterReminderMin() { return num("CLOSE_AFTER_REMINDER_MIN", 30); },
  /** Eval-only fault injection. Must never be set on Vercel. */
  get sabotage() { return process.env.EVAL_SABOTAGE || ""; },
  fromName: "Glowleaf Partnerships",
  classifierTimeoutMs: 40000,
};

export function timersValid(): boolean {
  return config.reminderAfterMin + config.closeAfterReminderMin <= 60;
}
