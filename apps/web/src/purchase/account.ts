// What the page can tell a buyer about the Hedera account behind their wallet, from the Mirror Node
// only (no key, no signing): does the account exist, has its public key been published, does it hold
// the payment token and how much. A wallet's EVM address maps to a Hedera account only after the
// address has received something; until the account has signed once its key is not on the Mirror
// Node, and the facilitator cannot check its signature.

export type BuyerAccount =
  | { kind: "no_account" }
  | { kind: "no_key"; accountId: string }
  | { kind: "unsupported_key"; accountId: string }
  | {
      kind: "ready";
      accountId: string;
      /** The compressed secp256k1 public key, hex. */
      publicKey: string;
      /** The payment token's balance in atomic units (0 when the token is not held). */
      balanceAtomic: string;
      associated: boolean;
    }
  | { kind: "mirror_unavailable" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export async function inspectBuyerAccount(
  mirrorUrl: string,
  evmAddress: string,
  tokenId: string,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): Promise<BuyerAccount> {
  const base = mirrorUrl.replace(/\/+$/, "");
  try {
    const response = await fetchImpl(`${base}/api/v1/accounts/${evmAddress.toLowerCase()}`);
    if (response.status === 404) return { kind: "no_account" };
    if (!response.ok) return { kind: "mirror_unavailable" };
    const body: unknown = await response.json();
    if (!isRecord(body) || typeof body.account !== "string") return { kind: "mirror_unavailable" };
    const accountId = body.account;
    const key = body.key;
    if (!isRecord(key) || typeof key.key !== "string") return { kind: "no_key", accountId };
    if (key._type !== "ECDSA_SECP256K1" || !/^0[23][0-9a-f]{64}$/i.test(key.key)) {
      return { kind: "unsupported_key", accountId };
    }
    const tokens = await fetchImpl(
      `${base}/api/v1/accounts/${accountId}/tokens?token.id=${encodeURIComponent(tokenId)}`,
    );
    if (!tokens.ok) return { kind: "mirror_unavailable" };
    const list: unknown = await tokens.json();
    const entry =
      isRecord(list) && Array.isArray(list.tokens)
        ? list.tokens.find((t) => isRecord(t) && t.token_id === tokenId)
        : undefined;
    const balance = isRecord(entry) && typeof entry.balance === "number" ? entry.balance : 0;
    return {
      kind: "ready",
      accountId,
      publicKey: key.key.toLowerCase(),
      balanceAtomic: String(balance),
      associated: entry !== undefined,
    };
  } catch {
    return { kind: "mirror_unavailable" };
  }
}
