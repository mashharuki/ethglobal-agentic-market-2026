import { z } from "zod";

// Non-secret settings come from Wrangler "vars"; secrets come from `wrangler secret put`.
// Only variable NAMES are ever reported when the configuration is wrong, never their values.

const ConfigSchema = z.object({
  /** Comma-separated origins allowed by CORS (the Vercel app). Empty means no browser origin. */
  ALLOWED_ORIGINS: z.string().default(""),
  /** x402 facilitator (Blocky402). Not a secret; payment routes answer 503 while unset. */
  FACILITATOR_URL: z.string().optional(),
  /** Hedera token id of the payment asset (test USDC). Buyers compare it with the seller's ENS. */
  PAYMENT_ASSET: z.string().optional(),
  PAYMENT_NETWORK: z.string().default("hedera:testnet"),
  /** Mirror Node base URL: reads of accounts, transactions and HCS messages. */
  HEDERA_MIRROR_NODE_URL: z.string().optional(),
  /** The HCS topic that holds version records. Only records on this topic make a version sellable. */
  HCS_TOPIC_ID: z.string().optional(),
  /** Privy app id (the token's audience) and the app's verification key (a public key, PEM). */
  PRIVY_APP_ID: z.string().optional(),
  PRIVY_VERIFICATION_KEY: z.string().optional(),
});

export interface PrivyConfig {
  appId: string;
  verificationKeyPem: string;
}

export interface PaymentConfig {
  facilitatorUrl: string;
  asset: string;
  network: string;
  mirrorUrl: string;
}

export interface AppConfig {
  allowedOrigins: string[];
  /** null until FACILITATOR_URL, PAYMENT_ASSET and HEDERA_MIRROR_NODE_URL are all set. */
  payment: PaymentConfig | null;
  /** null until HCS_TOPIC_ID is set; confirming a version record answers 503 until then. */
  hcsTopicId: string | null;
  /** null until both PRIVY_* variables are set; author routes then accept only the operator. */
  privy: PrivyConfig | null;
}

export class ConfigError extends Error {
  readonly invalid: string[];
  constructor(invalid: string[]) {
    super("invalid configuration");
    this.name = "ConfigError";
    this.invalid = invalid;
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
  const hcsTopicId = parsed.data.HCS_TOPIC_ID ?? null;
  if (hcsTopicId !== null && !/^\d+\.\d+\.\d+$/.test(hcsTopicId)) {
    throw new ConfigError(["HCS_TOPIC_ID"]);
  }
  const { PRIVY_APP_ID: appId, PRIVY_VERIFICATION_KEY: key } = parsed.data;
  // A key set as a one-line variable may carry its line breaks as the two characters \n.
  const privy =
    appId !== undefined && appId !== "" && key !== undefined && key !== ""
      ? { appId, verificationKeyPem: key.replace(/\\n/g, "\n") }
      : null;
  return { allowedOrigins, payment: loadPaymentConfig(parsed.data), hcsTopicId, privy };
}

const isHttpUrl = (value: string): boolean => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

function loadPaymentConfig(env: z.infer<typeof ConfigSchema>): PaymentConfig | null {
  const { FACILITATOR_URL, PAYMENT_ASSET, HEDERA_MIRROR_NODE_URL } = env;
  if (
    FACILITATOR_URL === undefined &&
    PAYMENT_ASSET === undefined &&
    HEDERA_MIRROR_NODE_URL === undefined
  ) {
    return null;
  }
  const invalid: string[] = [];
  if (FACILITATOR_URL === undefined || !isHttpUrl(FACILITATOR_URL)) invalid.push("FACILITATOR_URL");
  if (PAYMENT_ASSET === undefined || !/^\d+\.\d+\.\d+$/.test(PAYMENT_ASSET)) {
    invalid.push("PAYMENT_ASSET");
  }
  if (HEDERA_MIRROR_NODE_URL === undefined || !isHttpUrl(HEDERA_MIRROR_NODE_URL)) {
    invalid.push("HEDERA_MIRROR_NODE_URL");
  }
  if (!/^[a-z0-9]+:[a-z0-9-]+$/.test(env.PAYMENT_NETWORK)) invalid.push("PAYMENT_NETWORK");
  if (invalid.length > 0) throw new ConfigError(invalid);
  return {
    facilitatorUrl: (FACILITATOR_URL ?? "").replace(/\/+$/, ""),
    asset: PAYMENT_ASSET ?? "",
    network: env.PAYMENT_NETWORK,
    mirrorUrl: (HEDERA_MIRROR_NODE_URL ?? "").replace(/\/+$/, ""),
  };
}
