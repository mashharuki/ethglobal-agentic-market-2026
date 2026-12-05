import {
  AccountId,
  PublicKey,
  TokenId,
  TransactionId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { type ClientHederaSigner, createHederaClient } from "@x402/hedera";
import { type Hex, hexToBytes, keccak256 } from "viem";

// Signs the x402 payment of a Hedera account whose key lives in a wallet that can sign a raw
// secp256k1 hash (a Privy embedded wallet: `secp256k1_sign`). A Hedera ECDSA signature is a 64-byte
// r||s over the keccak256 of the transaction body, so the wallet signs that hash and nothing else.
// The result is the "partially signed TransferTransaction" the x402 Hedera scheme expects: the
// facilitator adds the fee payer's signature and submits it.

/** The order of the secp256k1 curve; a signature is normalised to the low-s form. */
const CURVE_ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/** `r||s` (64 bytes) from a wallet's signature: 64 bytes as they are, or 65 with a recovery byte. */
export function toHederaSignature(signature: Hex): Uint8Array {
  const bytes = hexToBytes(signature);
  if (bytes.length !== 64 && bytes.length !== 65) throw new Error("unexpected signature length");
  const r = bytes.slice(0, 32);
  let s = BigInt(
    `0x${Array.from(bytes.slice(32, 64), (b) => b.toString(16).padStart(2, "0")).join("")}`,
  );
  if (s > CURVE_ORDER / 2n) s = CURVE_ORDER - s;
  const out = new Uint8Array(64);
  out.set(r, 0);
  out.set(hexToBytes(`0x${s.toString(16).padStart(64, "0")}`), 32);
  return out;
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

export interface WalletHederaSignerInput {
  /** The Hedera account that pays the token (0.0.x). */
  accountId: string;
  /** The account's compressed secp256k1 public key, hex (from the Mirror Node or the wallet). */
  publicKey: string;
  /** Signs a 32-byte hash with the wallet's key and returns the signature (65 or 64 bytes, hex). */
  signHash: (hash: Hex) => Promise<Hex>;
}

export function createWalletHederaSigner(input: WalletHederaSignerInput): ClientHederaSigner {
  const payer = AccountId.fromString(input.accountId);
  const publicKey = PublicKey.fromStringECDSA(input.publicKey);
  return {
    accountId: payer.toString(),
    createPartiallySignedTransferTransaction: async (requirements) => {
      const feePayer = requirements.extra?.feePayer;
      if (typeof feePayer !== "string") {
        throw new Error("feePayer is required in paymentRequirements.extra");
      }
      const amount = BigInt(requirements.amount);
      if (amount <= 0n) throw new Error("amount must be greater than zero");
      if (requirements.asset === "0.0.0") throw new Error("only token payments are supported");

      const tokenId = TokenId.fromString(requirements.asset);
      const tx = new TransferTransaction()
        .addTokenTransfer(tokenId, payer, -amount)
        .addTokenTransfer(tokenId, AccountId.fromString(requirements.payTo), amount)
        .setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)));
      const client = createHederaClient(requirements.network);
      try {
        tx.freezeWith(client);
        const signed = await tx.signWith(publicKey, async (message) =>
          toHederaSignature(await input.signHash(keccak256(message))),
        );
        return toBase64(signed.toBytes());
      } finally {
        client.close();
      }
    },
  };
}
