import { afterEach, expect, it, vi } from "vitest";
import {
  checkDelegation,
  prepareDelegation,
  signDelegatedHash,
} from "../../apps/buyer-mcp/src/hosted/delegation.ts";
import type { Env } from "../../apps/buyer-mcp/src/hosted/session.ts";

afterEach(() => vi.unstubAllGlobals());

it("issues a time-bound raw-sign policy and verifies the exact signer policy", async () => {
  const address = `0x${"11".repeat(20)}`,
    walletId = "reader",
    owner = "did:privy:reader",
    expires = Date.now() + 60000;
  const env = {
    PRIVY_APP_ID: "app",
    PRIVY_APP_SECRET: "test",
    PRIVY_AUTHORIZATION_KEY: "test",
    PRIVY_SIGNER_ID: "buyer",
  } as Env;
  let policyId = "previous";
  const transport = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(url, init),
      path = new URL(req.url).pathname;
    if (path.includes("/users/"))
      return Response.json({ linked_accounts: [{ type: "wallet", address, id: walletId }] });
    if (path.includes("/wallets/"))
      return Response.json({
        chain_type: "ethereum",
        address,
        additional_signers: [{ signer_id: "buyer", override_policy_ids: [policyId] }],
      });
    expect(path).toBe("/v1/policies");
    expect(await req.json()).toMatchObject({
      rules: [
        {
          method: "secp256k1_sign",
          action: "ALLOW",
          conditions: [
            {
              field_source: "system",
              field: "current_unix_timestamp",
              operator: "lt",
              value: String(Math.floor(expires / 1000)),
            },
          ],
        },
      ],
    });
    return Response.json({ id: "new-policy" });
  });
  vi.stubGlobal("fetch", transport);
  expect(await prepareDelegation(env, walletId, address, expires, "session", owner)).toEqual({
    signerId: "buyer",
    policyId: "new-policy",
    replace: true,
  });
  expect(await checkDelegation(env, walletId, "new-policy")).toBe(false);
  policyId = "new-policy";
  expect(await checkDelegation(env, walletId, "new-policy")).toBe(true);
  await expect(
    prepareDelegation(env, "different-wallet", address, expires, "session", owner),
  ).rejects.toThrow("Wallet mismatch");
});

it("uses a Privy authorization signature and the grant deadline on the exact wallet RPC", async () => {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  if (!("privateKey" in keys)) throw Error("Missing test key");
  const bytes = await crypto.subtle.exportKey("pkcs8", keys.privateKey);
  if (!(bytes instanceof ArrayBuffer)) throw Error("Unexpected test key format");
  const key = btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const expires = Date.now() + 60000,
    hash = `0x${"12".repeat(32)}` as const,
    signature = `0x${"34".repeat(65)}`;
  const env = {
    PRIVY_APP_ID: "app",
    PRIVY_APP_SECRET: "fixture",
    PRIVY_AUTHORIZATION_KEY: key,
    PRIVY_SIGNER_ID: "buyer",
  } as Env;
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(url, init);
    expect(new URL(req.url).pathname).toBe("/v1/wallets/reader/rpc");
    expect(req.headers.get("privy-authorization-signature")).toBeTruthy();
    expect(req.headers.get("privy-request-expiry")).toBe(String(expires));
    expect(await req.json()).toEqual({
      chain_type: "ethereum",
      method: "secp256k1_sign",
      params: { hash },
    });
    return Response.json({ method: "secp256k1_sign", data: { encoding: "hex", signature } });
  });
  expect(await signDelegatedHash(env, "reader", hash, expires)).toBe(signature);
});
