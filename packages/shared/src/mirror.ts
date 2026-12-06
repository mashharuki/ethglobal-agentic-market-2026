import { type Address, type Hex, isAddress, isHex } from "viem";
import { z } from "zod";

// Read-only access to a Hedera Mirror Node. Reads go through the Mirror Node, not consensus
// nodes (which return BUSY under load). Every response is validated before use.

export class MirrorError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.status = status;
    this.name = "MirrorError";
  }
}

export interface MirrorClient {
  baseUrl: string;
  fetch: typeof fetch;
}

export function createMirrorClient(baseUrl: string, fetchImpl: typeof fetch = fetch): MirrorClient {
  // Wrapped on purpose: `client.fetch(...)` would call a bare Workers `fetch` with `this` set to
  // the client, which Workers rejects ("Illegal invocation").
  return { baseUrl: baseUrl.replace(/\/+$/, ""), fetch: (input, init) => fetchImpl(input, init) };
}

const ACCOUNT_ID = /^(\d+)\.(\d+)\.(\d+)$/;

/** Normalizes a Hedera account id to `shard.realm.num` (drops a `-xxxxx` checksum suffix). */
export function normalizeAccountId(input: string): string {
  const withoutChecksum = input.trim().replace(/-[a-z]{5}$/, "");
  if (!ACCOUNT_ID.test(withoutChecksum)) throw new MirrorError(`invalid account id: ${input}`);
  return withoutChecksum;
}

/**
 * A Hedera entity's EVM "long-zero" address (`0x00000000000000000000000000000000` + the entity
 * number) as an id `0.0.n`; null for an alias address. Token ids are expressed this way in ENS.
 */
export function hederaIdFromLongZeroAddress(address: string): string | null {
  const hex = address.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(hex) || !/^0{24}/.test(hex)) return null;
  return `0.0.${BigInt(`0x${hex.slice(24)}`)}`;
}

/** `0.0.1234@1700000000.123456789` (SDK form) -> `0.0.1234-1700000000-123456789` (Mirror form). */
export function toMirrorTransactionId(id: string): string {
  const sdk = /^(\d+\.\d+\.\d+)@(\d+)\.(\d{1,9})$/.exec(id.trim());
  if (sdk) return `${sdk[1]}-${sdk[2]}-${(sdk[3] ?? "").padStart(9, "0")}`;
  if (/^\d+\.\d+\.\d+-\d+-\d{9}$/.test(id.trim())) return id.trim();
  throw new MirrorError(`invalid transaction id: ${id}`);
}

const toNanos = (timestamp: string): bigint => {
  const match = /^(\d+)\.(\d{1,9})$/.exec(timestamp);
  if (!match) throw new MirrorError(`invalid consensus timestamp: ${timestamp}`);
  return BigInt(match[1] ?? "0") * 1_000_000_000n + BigInt((match[2] ?? "0").padEnd(9, "0"));
};

/**
 * Compares two consensus timestamps (`seconds.nanos`). A transaction id embeds the time the
 * sender chose, not the time it reached consensus, so always compare consensus timestamps.
 */
export function compareConsensusTimestamps(a: string, b: string): -1 | 0 | 1 {
  const x = toNanos(a);
  const y = toNanos(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

async function request<T>(
  client: MirrorClient,
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T | null> {
  const response = await client.fetch(`${client.baseUrl}${path}`, init);
  if (response.status === 404) return null;
  if (!response.ok) throw new MirrorError(`mirror node error on ${path}`, response.status);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new MirrorError(`unexpected mirror node response on ${path}`);
  return parsed.data;
}

const accountSchema = z.object({ account: z.string() });

/** Resolves an EVM address (alias or long-zero form) to its Hedera account id; null if none. */
export async function accountIdForEvmAddress(
  client: MirrorClient,
  address: Address,
): Promise<string | null> {
  const result = await request(client, `/api/v1/accounts/${address.toLowerCase()}`, accountSchema);
  return result ? normalizeAccountId(result.account) : null;
}

const accountKeySchema = z.object({
  account: z.string(),
  key: z.object({ _type: z.string(), key: z.string() }).nullish(),
});

export type AccountKey = { kind: "ecdsa"; publicKey: string } | { kind: "unsupported" };

/**
 * The account's public key, when it is a single compressed ECDSA secp256k1 key (the only kind a
 * signature can be checked against, R-15). Any other key shape is reported as unsupported.
 * null when the account does not exist.
 */
export async function getAccountEcdsaKey(
  client: MirrorClient,
  accountId: string,
): Promise<AccountKey | null> {
  const result = await request(
    client,
    `/api/v1/accounts/${normalizeAccountId(accountId)}`,
    accountKeySchema,
  );
  if (!result) return null;
  const key = result.key;
  if (key?._type === "ECDSA_SECP256K1" && /^0[23][0-9a-f]{64}$/i.test(key.key)) {
    return { kind: "ecdsa", publicKey: key.key.toLowerCase() };
  }
  return { kind: "unsupported" };
}

const tokenRelationshipSchema = z.object({
  tokens: z.array(z.object({ token_id: z.string() })),
});

/**
 * True when the account is associated with the token. Uses `/accounts/{id}/tokens?token.id=`;
 * `balance.tokens` on `/accounts/{id}` lags behind (periodic snapshot).
 */
export async function isTokenAssociated(
  client: MirrorClient,
  accountId: string,
  tokenId: string,
): Promise<boolean> {
  const id = normalizeAccountId(accountId);
  const token = normalizeAccountId(tokenId);
  const result = await request(
    client,
    `/api/v1/accounts/${id}/tokens?token.id=${token}`,
    tokenRelationshipSchema,
  );
  return result?.tokens.some((t) => t.token_id === token) ?? false;
}

const transactionSchema = z.object({
  transactions: z.array(
    z.object({
      result: z.string(),
      consensus_timestamp: z.string(),
      nonce: z.number().optional(),
      token_transfers: z
        .array(z.object({ token_id: z.string(), account: z.string(), amount: z.number() }))
        .optional(),
    }),
  ),
});

export interface TokenTransferSummary {
  success: boolean;
  consensusTimestamp: string;
  /** Net transfers of the token (positive = received, negative = sent), in atomic units. */
  transfers: { account: string; amount: bigint }[];
}

/** Reads a transaction and returns the transfers of one token. null if it is not found. */
export async function getTokenTransfers(
  client: MirrorClient,
  transactionId: string,
  tokenId: string,
): Promise<TokenTransferSummary | null> {
  const result = await request(
    client,
    `/api/v1/transactions/${toMirrorTransactionId(transactionId)}`,
    transactionSchema,
  );
  const parent = result?.transactions.find((t) => (t.nonce ?? 0) === 0);
  if (!parent) return null;
  const token = normalizeAccountId(tokenId);
  return {
    success: parent.result === "SUCCESS",
    consensusTimestamp: parent.consensus_timestamp,
    transfers: (parent.token_transfers ?? [])
      .filter((t) => t.token_id === token)
      .map((t) => ({ account: t.account, amount: BigInt(t.amount) })),
  };
}

const hcsMessageSchema = z.object({
  message: z.string(),
  consensus_timestamp: z.string(),
  sequence_number: z.number(),
  topic_id: z.string(),
  // The account that paid for (sent) the message. Older fixtures and some nodes omit it.
  payer_account_id: z.string().nullish(),
});

export interface HcsMessage {
  topicId: string;
  sequence: number;
  consensusTimestamp: string;
  /** UTF-8 text of the message payload. */
  message: string;
  /** The account that submitted (and paid for) the message; null when the node did not say. */
  payerAccountId: string | null;
}

/** Reads one HCS message by topic and sequence number. null if it does not exist. */
export async function getHcsMessage(
  client: MirrorClient,
  topicId: string,
  sequence: number,
): Promise<HcsMessage | null> {
  const topic = normalizeAccountId(topicId);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new MirrorError(`invalid sequence number: ${sequence}`);
  }
  const result = await request(
    client,
    `/api/v1/topics/${topic}/messages/${sequence}`,
    hcsMessageSchema,
  );
  return result ? decodeHcs(result) : null;
}

const hcsListSchema = z.object({
  messages: z.array(hcsMessageSchema),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
});

const decodeHcs = (m: z.infer<typeof hcsMessageSchema>): HcsMessage => {
  const bytes = Uint8Array.from(atob(m.message), (c) => c.charCodeAt(0));
  return {
    topicId: m.topic_id,
    sequence: m.sequence_number,
    consensusTimestamp: m.consensus_timestamp,
    message: new TextDecoder().decode(bytes),
    payerAccountId: m.payer_account_id ?? null,
  };
};

/**
 * One page of a topic's messages, newest first. `next` is the path of the following page, or
 * null on the last page. Used to look for a record that may already exist before writing one.
 */
export async function listHcsMessages(
  client: MirrorClient,
  topicId: string,
  options: { limit?: number; nextPath?: string } = {},
): Promise<{ messages: HcsMessage[]; next: string | null }> {
  const topic = normalizeAccountId(topicId);
  const path =
    options.nextPath ?? `/api/v1/topics/${topic}/messages?order=desc&limit=${options.limit ?? 100}`;
  if (!path.startsWith(`/api/v1/topics/${topic}/messages`)) {
    throw new MirrorError("unexpected next link from the mirror node");
  }
  const result = await request(client, path, hcsListSchema);
  if (!result) return { messages: [], next: null };
  return { messages: result.messages.map(decodeHcs), next: result.links?.next ?? null };
}

const contractCallSchema = z.object({ result: z.string() });

/** Read-only contract call through the Mirror Node (`POST /api/v1/contracts/call`). */
export async function contractCall(client: MirrorClient, to: Address, data: Hex): Promise<Hex> {
  if (!isAddress(to) || !isHex(data)) throw new MirrorError("invalid contract call arguments");
  const result = await request(client, "/api/v1/contracts/call", contractCallSchema, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ block: "latest", to, data, estimate: false }),
  });
  if (!result || !isHex(result.result)) throw new MirrorError("contract call returned no result");
  return result.result;
}
