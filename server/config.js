import "dotenv/config";

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || "postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz",
  redisUrl: process.env.REDIS_URL || "",
  jwtSecret: process.env.JWT_SECRET || "",
  llmProvider: (process.env.LLM_PROVIDER || "groq").toLowerCase(),
  llmApiKey: process.env.LLM_API_KEY || "",
  llmModel: process.env.LLM_MODEL || "",
  groqApiKey: process.env.GROQ_API_KEY || "",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  openrouterApiKey: process.env.OPENROUTER_API_KEY || "",
  adminEmail: process.env.ADMIN_EMAIL || "admin@krikbuzz.local",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  fanPassword: process.env.FAN_PASSWORD || "",
  simulatorMode: (process.env.SIMULATOR_MODE || "fixed").toLowerCase(),
  simulatorIntervalMs: Math.min(3000, Math.max(1000, Number(process.env.SIMULATOR_INTERVAL_MS || 2800))),
  postCommentaryDelayMs: Math.max(500, Number(process.env.POST_COMMENTARY_DELAY_MS || 5000)),
  runupDelayMs: Math.max(0, Number(process.env.RUNUP_DELAY_MS || 1800)),
  simulatorEnabled: (process.env.SIMULATOR_ENABLED ?? "true").toLowerCase() !== "false",
  instanceId: process.env.INSTANCE_ID || "local",
};

export function assertConfig() {
  if (!config.jwtSecret) {
    throw new Error(
      "JWT_SECRET is required. Copy .env.example to .env and set JWT_SECRET before starting the server."
    );
  }
}
