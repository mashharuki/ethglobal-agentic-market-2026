import {
  AccountId,
  PublicKey,
  TokenAssociateTransaction,
  TokenId,
  type Transaction,
  TransactionId,
} from "@hiero-ledger/sdk";
import { createHederaClient } from "@x402/hedera";
import { type Hex, hexToBytes, keccak256, recoverPublicKey, toBytes, toHex } from "viem";
import { publicKeyToAddress } from "viem/accounts";
import { toHederaSignature } from "./signer.ts";

// Making the Hedera account behind a wallet usable for payments. An account made by sending HBAR to a
// wallet's EVM address has not signed anything yet, so its public key is not on the Mirror Node and
// nobody can check its signatures. Its first transaction publishes the key. Associating the payment
// token is that transaction (and the account needs the association anyway). The wallet signs only a
// raw hash; the page sends the transaction.

/** Any fixed text works: only the signature's public key is wanted, nothing is authorised by it. */
const KEY_PROBE = "FetchDog: find the public key of this wallet";

/** The compressed secp256k1 public key (hex) of the wallet at `address`, from one signature. */
export async function recoverWalletPublicKey(
  address: string,
  signHash: (hash: Hex) => Promise<Hex>,
): Promise<string> {
  const hash = keccak256(toBytes(KEY_PROBE));
  const uncompressed = await recoverPublicKey({ hash, signature: await signHash(hash) });
  if (publicKeyToAddress(uncompressed).toLowerCase() !== address.toLowerCase()) {
    throw new Error("the signature does not come from this wallet");
  }
  const bytes = hexToBytes(uncompressed); // 0x04 || x || y
  const parity = (bytes[64] ?? 0) % 2 === 0 ? "02" : "03";
  return `${parity}${toHex(bytes.slice(1, 33)).slice(2)}`;
}

/** The signed association transaction; the account is its payer, so its first signature is this one. */
export async function buildSignedAssociation(input: {
  accountId: string;
  tokenId: string;
  publicKey: string;
  signHash: (hash: Hex) => Promise<Hex>;
  network: string;
}): Promise<{ transaction: Transaction; close: () => void }> {
  const account = AccountId.fromString(input.accountId);
  const client = createHederaClient(input.network);
  const publicKey = PublicKey.fromStringECDSA(input.publicKey);
  const transaction = new TokenAssociateTransaction()
    .setAccountId(account)
    .setTokenIds([TokenId.fromString(input.tokenId)])
    .setTransactionId(TransactionId.generate(account))
    .freezeWith(client);
  await transaction.signWith(publicKey, async (message) =>
    toHederaSignature(await input.signHash(keccak256(message))),
  );
  return { transaction, close: () => client.close() };
}

/** Signs the association with the wallet and sends it; resolves when the network has accepted it. */
export async function associateWithWallet(input: {
  accountId: string;
  tokenId: string;
  publicKey: string;
  signHash: (hash: Hex) => Promise<Hex>;
  network?: string;
}): Promise<void> {
  const network = input.network ?? "hedera:testnet";
  const { transaction, close } = await buildSignedAssociation({ ...input, network });
  const client = createHederaClient(network);
  try {
    const response = await transaction.execute(client);
    await response.getReceipt(client);
  } catch (error) {
    // Already associated is the state we want.
    if (!(error instanceof Error && /TOKEN_ALREADY_ASSOCIATED/.test(error.message))) throw error;
  } finally {
    client.close();
    close();
  }
}
