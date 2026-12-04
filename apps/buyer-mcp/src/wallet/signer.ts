import { getAccountEcdsaKey, type MirrorClient } from "@fetchdog/shared";
import { PrivateKey } from "@hiero-ledger/sdk";
import { type ClientHederaSigner, createClientHederaSigner } from "@x402/hedera";

// Signing with the buyer's own ECDSA key from the environment. The key is never logged or put in
// an error. Only ECDSA accounts are supported (R-15): anything else is reported BEFORE signing.

export type SignerLoad =
  | { ok: true; signer: ClientHederaSigner }
  | {
      ok: false;
      reason: "invalid_key" | "account_not_found" | "unsupported_key_type" | "key_mismatch";
    };

export async function loadSigner(
  mirror: MirrorClient,
  input: { accountId: string; privateKey: string },
): Promise<SignerLoad> {
  let privateKey: PrivateKey;
  try {
    privateKey = PrivateKey.fromStringECDSA(input.privateKey.trim().replace(/^0x/i, ""));
  } catch {
    return { ok: false, reason: "invalid_key" };
  }
  const account = await getAccountEcdsaKey(mirror, input.accountId);
  if (account === null) return { ok: false, reason: "account_not_found" };
  if (account.kind !== "ecdsa") return { ok: false, reason: "unsupported_key_type" };
  if (account.publicKey !== privateKey.publicKey.toStringRaw().toLowerCase()) {
    return { ok: false, reason: "key_mismatch" };
  }
  return { ok: true, signer: createClientHederaSigner(input.accountId, privateKey) };
}
