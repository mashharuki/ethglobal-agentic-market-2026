import { type Hex, hexToBytes, isHex, keccak256, recoverPublicKey, toBytes, toHex } from "viem";

// Checks a signature made by a Hedera ECDSA (secp256k1) account. The Hedera SDK signs the keccak256
// hash of the message and returns the 64-byte r||s signature, with no recovery id. The public key
// is recovered from the signature under both recovery ids and compared with the account's
// compressed key (the only kind this product supports, R-15). Used by the redeem route (R-08).

const strip = (value: string): string => value.replace(/^0x/i, "").toLowerCase();

/** `04 || x || y` (uncompressed) -> `02|03 || x` (compressed), lowercase hex without 0x. */
function compress(uncompressed: Hex): string {
  const bytes = hexToBytes(uncompressed);
  const prefix = (bytes[64] ?? 0) % 2 === 0 ? "02" : "03";
  return prefix + toHex(bytes.slice(1, 33)).slice(2);
}

export async function verifyHederaEcdsa(input: {
  publicKey: string;
  message: string;
  signature: string;
}): Promise<boolean> {
  const key = strip(input.publicKey);
  const signature = strip(input.signature);
  if (!/^0[23][0-9a-f]{64}$/.test(key) || !/^[0-9a-f]{128}$/.test(signature)) return false;
  const hash = keccak256(toBytes(input.message));
  const r: Hex = `0x${signature.slice(0, 64)}`;
  const s: Hex = `0x${signature.slice(64)}`;
  if (!isHex(r) || !isHex(s)) return false;
  for (const yParity of [0, 1] as const) {
    try {
      const recovered = await recoverPublicKey({ hash, signature: { r, s, yParity } });
      if (compress(recovered) === key) return true;
    } catch {
      // this recovery id does not give a valid point
    }
  }
  return false;
}
