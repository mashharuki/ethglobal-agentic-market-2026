import { z } from "zod";

// Read from the environment (.env.example lists the names). Only variable NAMES are ever reported
// when something is missing or wrong, never values.

const EnvSchema = z.object({
  SEPOLIA_RPC_URL: z.url(),
  HEDERA_MIRROR_NODE_URL: z.url(),
});

export interface BuyerConfig {
  sepoliaRpcUrl: string;
  mirrorUrl: string;
}

export function loadConfig(env: Record<string, string | undefined>): BuyerConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))];
    throw new Error(`missing or invalid environment variables: ${names.join(", ")}`);
  }
  return {
    sepoliaRpcUrl: parsed.data.SEPOLIA_RPC_URL,
    mirrorUrl: parsed.data.HEDERA_MIRROR_NODE_URL,
  };
}
