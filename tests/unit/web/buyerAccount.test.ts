import { describe, expect, it } from "vitest";
import { inspectBuyerAccount } from "../../../apps/web/src/purchase/account";

// What the page says about the Hedera account behind a wallet, read from the Mirror Node.

const MIRROR = "https://mirror.test";
const EVM = "0xD1D13C313FfBB0dD00898D8c705794D082Dc388e";
const TOKEN = "0.0.429274";
const KEY = `02${"ab".repeat(32)}`;

const mirror = (routes: Record<string, { status?: number; body?: unknown }>): typeof fetch =>
  (async (input: RequestInfo | URL) => {
    const url = String(input);
    const hit = Object.entries(routes).find(([path]) => url.includes(path));
    if (hit === undefined) return new Response("{}", { status: 500 });
    const { status = 200, body = {} } = hit[1];
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;

describe("inspectBuyerAccount", () => {
  it("says there is no account for an address that has received nothing", async () => {
    const fetchImpl = mirror({ [`/accounts/${EVM.toLowerCase()}`]: { status: 404 } });
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, fetchImpl)).toEqual({
      kind: "no_account",
    });
  });

  it("says the key is not published yet for an account that has not signed (a hollow account)", async () => {
    const fetchImpl = mirror({
      [`/accounts/${EVM.toLowerCase()}`]: { body: { account: "0.0.11740848", key: null } },
    });
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, fetchImpl)).toEqual({
      kind: "no_key",
      accountId: "0.0.11740848",
    });
  });

  it("does not accept a key that is not ECDSA", async () => {
    const fetchImpl = mirror({
      [`/accounts/${EVM.toLowerCase()}`]: {
        body: { account: "0.0.5", key: { _type: "ED25519", key: "ab".repeat(32) } },
      },
    });
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, fetchImpl)).toEqual({
      kind: "unsupported_key",
      accountId: "0.0.5",
    });
  });

  it("gives the public key, the balance and whether the token is held", async () => {
    const fetchImpl = mirror({
      "/tokens?token.id=": { body: { tokens: [{ token_id: TOKEN, balance: 50000 }] } },
      [`/accounts/${EVM.toLowerCase()}`]: {
        body: {
          account: "0.0.11740848",
          key: { _type: "ECDSA_SECP256K1", key: KEY.toUpperCase().replace("02", "02") },
        },
      },
    });
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, fetchImpl)).toEqual({
      kind: "ready",
      accountId: "0.0.11740848",
      publicKey: KEY,
      balanceAtomic: "50000",
      associated: true,
    });
  });

  it("reports a token that is not held as a zero balance, not associated", async () => {
    const fetchImpl = mirror({
      "/tokens?token.id=": { body: { tokens: [] } },
      [`/accounts/${EVM.toLowerCase()}`]: {
        body: { account: "0.0.9", key: { _type: "ECDSA_SECP256K1", key: KEY } },
      },
    });
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, fetchImpl)).toMatchObject({
      kind: "ready",
      balanceAtomic: "0",
      associated: false,
    });
  });

  it("says the Mirror Node is unavailable instead of guessing", async () => {
    const down = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch;
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, down)).toEqual({
      kind: "mirror_unavailable",
    });
    const broken = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await inspectBuyerAccount(MIRROR, EVM, TOKEN, broken)).toEqual({
      kind: "mirror_unavailable",
    });
  });
});
