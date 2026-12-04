import { z } from "zod";

// Non-secret settings come from Wrangler "vars"; secrets come from `wrangler secret put`.
// Only variable NAMES are ever reported when the configuration is wrong, never their values.

const ConfigSchema = z.object({
  /** Comma-separated origins allowed by CORS (the Vercel app). Empty means no browser origin. */
  ALLOWED_ORIGINS: z.string().default(""),
});

export interface AppConfig {
  allowedOrigins: string[];
}

export class ConfigError extends Error {
  constructor(readonly invalid: string[]) {
    super("invalid configuration");
    this.name = "ConfigError";
  }
}

export function loadConfig(env: Record<string, unknown>): AppConfig {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError([...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))]);
  }
  const allowedOrigins = parsed.data.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  for (const origin of allowedOrigins) {
    try {
      const url = new URL(origin);
      if (url.origin !== origin) throw new Error("not an origin");
    } catch {
      throw new ConfigError(["ALLOWED_ORIGINS"]);
    }
  }
  return { allowedOrigins };
}
