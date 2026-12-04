import { describe, expect, it } from "vitest";
import { loadSigner } from "../../../apps/buyer-mcp/src/wallet/signer";
import { createMirrorClient } from "../../../packages/shared/src/index";
import { fakeFetch, jsonResponse } from "../shared/fixtures";

const ACCOUNT = "0.0.5005";
// Throwaway test keys generated for this file; they hold nothing and belong to no account.
const privateHex = "cff77964596713b8c19cb81b9341c0cd0116c9df69c5d37f2adf4b58c2120feb";
const publicKey = "033ab66b15724e3be42f6099e3be9596903191c2993b244f861c7450394a79b8bc";
const OTHER_PUBLIC_KEY = "038b086a6971f07aee94636b081ede33203de39331e44596f786c7028e71c61c93";

const mirrorWith = (account: unknown, status = 200) =>
  createMirrorClient(
    "https://mirror.example",
    fakeFetch({ [`/api/v1/accounts/${ACCOUNT}`]: () => jsonResponse(account, status) }),
  );

describe("loadSigner (ECDSA only, R-15)", () => {
  it("accepts an ECDSA key that is the account's key", async () => {
    const mirror = mirrorWith({
      account: ACCOUNT,
      key: { _type: "ECDSA_SECP256K1", key: publicKey },
    });
    const result = await loadSigner(mirror, { accountId: ACCOUNT, privateKey: `0x${privateHex}` });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.signer.accountId).toBe(ACCOUNT);
  });

  it("says so before signing when the account uses another key type", async () => {
    const mirror = mirrorWith({
      account: ACCOUNT,
      key: { _type: "ED25519", key: "ab".repeat(32) },
    });
    expect(await loadSigner(mirror, { accountId: ACCOUNT, privateKey: privateHex })).toEqual({
      ok: false,
      reason: "unsupported_key_type",
    });
  });

  it("refuses a key that does not belong to the account", async () => {
    const mirror = mirrorWith({
      account: ACCOUNT,
      key: { _type: "ECDSA_SECP256K1", key: OTHER_PUBLIC_KEY },
    });
    expect(await loadSigner(mirror, { accountId: ACCOUNT, privateKey: privateHex })).toEqual({
      ok: false,
      reason: "key_mismatch",
    });
  });

  it("reports an unknown account and a malformed key without echoing the key", async () => {
    expect(
      await loadSigner(mirrorWith({}, 404), { accountId: ACCOUNT, privateKey: privateHex }),
    ).toEqual({
      ok: false,
      reason: "account_not_found",
    });
    const bad = await loadSigner(mirrorWith({}), {
      accountId: ACCOUNT,
      privateKey: "not-a-key-SECRET",
    });
    expect(bad).toEqual({ ok: false, reason: "invalid_key" });
    expect(JSON.stringify(bad)).not.toContain("SECRET");
  });
});
