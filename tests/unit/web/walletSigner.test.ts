import { PrivateKey, Transaction, TransferTransaction } from "@hiero-ledger/sdk";
import { hexToBytes, serializeSignature, toHex } from "viem";
import { sign } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { createWalletHederaSigner, toHederaSignature } from "../../../apps/web/src/purchase/signer";

// The browser signs a Hedera payment with a wallet that can only sign a raw secp256k1 hash (Privy's
// `secp256k1_sign`). Here a local key plays the wallet, and the result must be a transaction that
// the Hedera SDK itself accepts as signed by that key.

const privateKey = PrivateKey.generateECDSA();
const publicKey = privateKey.publicKey;
const rawKey = toHex(privateKey.toBytesRaw());

type Requirements = Parameters<
  ReturnType<typeof createWalletHederaSigner>["createPartiallySignedTransferTransaction"]
>[0];

const requirements: Requirements = {
  scheme: "exact",
  network: "hedera:testnet",
  asset: "0.0.429274",
  amount: "10000",
  payTo: "0.0.11723619",
  maxTimeoutSeconds: 60,
  extra: { feePayer: "0.0.7162784" },
};

// What the wallet does: signs the hash it is given and returns r||s||v.
const walletSignHash = async (hash: `0x${string}`) =>
  serializeSignature(await sign({ hash, privateKey: rawKey }));

describe("createWalletHederaSigner", () => {
  const signer = createWalletHederaSigner({
    accountId: "0.0.11740848",
    publicKey: publicKey.toStringRaw(),
    signHash: walletSignHash,
  });

  it("builds a one-transfer token payment from the buyer to the payee, paid for by the fee payer", async () => {
    const base64 = await signer.createPartiallySignedTransferTransaction(requirements);
    const tx = Transaction.fromBytes(Buffer.from(base64, "base64"));
    expect(tx).toBeInstanceOf(TransferTransaction);
    const transfers = (tx as TransferTransaction).tokenTransfers;
    const entries: string[][] = [];
    for (const token of transfers.keys()) {
      const byAccount = transfers.get(token);
      for (const account of byAccount?.keys() ?? []) {
        entries.push([token.toString(), account.toString(), String(byAccount?.get(account))]);
      }
    }
    expect(entries.sort()).toEqual(
      [
        ["0.0.429274", "0.0.11740848", "-10000"],
        ["0.0.429274", "0.0.11723619", "10000"],
      ].sort(),
    );
    expect((tx as TransferTransaction).transactionId?.accountId?.toString()).toBe("0.0.7162784");
  });

  it("carries a signature that the Hedera SDK verifies for the buyer's key", async () => {
    const base64 = await signer.createPartiallySignedTransferTransaction(requirements);
    const tx = Transaction.fromBytes(Buffer.from(base64, "base64"));
    expect(publicKey.verifyTransaction(tx)).toBe(true);
    // and not for another key
    expect(PrivateKey.generateECDSA().publicKey.verifyTransaction(tx)).toBe(false);
  });

  it("refuses a payment it should not sign", async () => {
    await expect(
      signer.createPartiallySignedTransferTransaction({ ...requirements, extra: {} }),
    ).rejects.toThrow(/feePayer/);
    await expect(
      signer.createPartiallySignedTransferTransaction({ ...requirements, amount: "0" }),
    ).rejects.toThrow(/greater than zero/);
    await expect(
      signer.createPartiallySignedTransferTransaction({ ...requirements, asset: "0.0.0" }),
    ).rejects.toThrow(/token/);
  });
});

describe("toHederaSignature", () => {
  it("drops the recovery byte and keeps r||s", () => {
    const r = "11".repeat(32);
    const s = "01".padStart(64, "0");
    expect(toHederaSignature(`0x${r}${s}1b`)).toHaveLength(64);
    expect(Array.from(toHederaSignature(`0x${r}${s}1b`).slice(0, 32))).toEqual(
      Array.from(hexToBytes(`0x${r}`)),
    );
  });

  it("turns a high s into the low-s form", () => {
    const n = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
    const highS = n - 5n;
    const out = toHederaSignature(`0x${"22".repeat(32)}${highS.toString(16).padStart(64, "0")}`);
    expect(Array.from(out.slice(32))).toEqual(
      Array.from(hexToBytes(`0x${"05".padStart(64, "0")}`)),
    );
  });

  it("rejects a signature of the wrong length", () => {
    expect(() => toHederaSignature("0x1234")).toThrow(/length/);
  });
});
