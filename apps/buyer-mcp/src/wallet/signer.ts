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

/**
 * Signs a message with the buyer's ECDSA key the way Hedera does (keccak256 of the message, a
 * 64-byte r||s signature) and returns the compressed public key that checks it. Used to redeem a
 * purchase (research R-08). The key stays in this process; neither it nor an error carries it.
 */
export function signMessage(
  privateKey: string,
  message: string,
): { signature: string; publicKey: string } | null {
  try {
    const key = PrivateKey.fromStringECDSA(privateKey.trim().replace(/^0x/i, ""));
    const signature = key.sign(new TextEncoder().encode(message));
    return {
      signature: Array.from(signature, (b) => b.toString(16).padStart(2, "0")).join(""),
      publicKey: key.publicKey.toStringRaw().toLowerCase(),
    };
  } catch {
    return null;
  }
}
