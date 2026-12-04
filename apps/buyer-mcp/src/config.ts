import { z } from "zod";

// Read from the environment (.env.example lists the names). Only variable NAMES are ever reported
// when something is missing or wrong, never values.

const EnvSchema = z.object({
  SEPOLIA_RPC_URL: z.url(),
  HEDERA_MIRROR_NODE_URL: z.url(),
  API_BASE_URL: z.url(),
  BUYER_SPEND_LOG: z.string().min(1).default(".fetchdog/spend.jsonl"),
  BUYER_ACCOUNT_ID: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
  BUYER_PRIVATE_KEY: z.string().min(1).optional(),
});

export interface BuyerConfig {
  sepoliaRpcUrl: string;
  mirrorUrl: string;
  apiBaseUrl: string;
  spendLogPath: string;
  /** Only needed to buy. Searching, resolving and assessing work without them. */
  account: { accountId: string; privateKey: string } | null;
}

export function loadConfig(env: Record<string, string | undefined>): BuyerConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))];
    throw new Error(`missing or invalid environment variables: ${names.join(", ")}`);
  }
  const { BUYER_ACCOUNT_ID: accountId, BUYER_PRIVATE_KEY: privateKey } = parsed.data;
  return {
    sepoliaRpcUrl: parsed.data.SEPOLIA_RPC_URL,
    mirrorUrl: parsed.data.HEDERA_MIRROR_NODE_URL,
    apiBaseUrl: parsed.data.API_BASE_URL,
    spendLogPath: parsed.data.BUYER_SPEND_LOG,
    account: accountId && privateKey ? { accountId, privateKey } : null,
  };
}
