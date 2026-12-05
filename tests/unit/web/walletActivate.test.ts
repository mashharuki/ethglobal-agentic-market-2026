import { PrivateKey, TokenAssociateTransaction, Transaction } from "@hiero-ledger/sdk";
import { serializeSignature, toHex } from "viem";
import { privateKeyToAccount, sign } from "viem/accounts";
import { describe, expect, it } from "vitest";
import {
  buildSignedAssociation,
  recoverWalletPublicKey,
} from "../../../apps/web/src/purchase/activate";

// Making a wallet's Hedera account usable: finding the wallet's public key from one signature, and
// the association transaction the wallet signs (the account's first signature).

const hederaKey = PrivateKey.generateECDSA();
const rawKey = toHex(hederaKey.toBytesRaw());
const address = privateKeyToAccount(rawKey).address;

const walletSignHash = async (hash: `0x${string}`) =>
  serializeSignature(await sign({ hash, privateKey: rawKey }));

describe("recoverWalletPublicKey", () => {
  it("finds the compressed public key of the wallet, the one Hedera uses for the account", async () => {
    expect(await recoverWalletPublicKey(address, walletSignHash)).toBe(
      hederaKey.publicKey.toStringRaw(),
    );
  });

  it("refuses a signature that does not come from the wallet at that address", async () => {
    const other = privateKeyToAccount(toHex(PrivateKey.generateECDSA().toBytesRaw())).address;
    await expect(recoverWalletPublicKey(other, walletSignHash)).rejects.toThrow(/does not come/);
  });
});

describe("buildSignedAssociation", () => {
  it("associates the token with the account, paid for and signed by the account itself", async () => {
    const { transaction, close } = await buildSignedAssociation({
      accountId: "0.0.11740848",
      tokenId: "0.0.429274",
      publicKey: hederaKey.publicKey.toStringRaw(),
      signHash: walletSignHash,
      network: "hedera:testnet",
    });
    close();
    const tx = Transaction.fromBytes(transaction.toBytes());
    expect(tx).toBeInstanceOf(TokenAssociateTransaction);
    const association = tx as TokenAssociateTransaction;
    expect(association.accountId?.toString()).toBe("0.0.11740848");
    expect(association.tokenIds?.map((t) => t.toString())).toEqual(["0.0.429274"]);
    expect(association.transactionId?.accountId?.toString()).toBe("0.0.11740848");
    expect(hederaKey.publicKey.verifyTransaction(tx)).toBe(true);
    expect(PrivateKey.generateECDSA().publicKey.verifyTransaction(tx)).toBe(false);
  });
});
