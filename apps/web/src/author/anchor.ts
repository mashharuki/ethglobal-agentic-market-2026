import { encodeVersionRecord, type VersionRecord } from "@fetchdog/shared";
import {
  AccountId,
  PublicKey,
  TopicId,
  TopicMessageSubmitTransaction,
  type Transaction,
  TransactionId,
} from "@hiero-ledger/sdk";
import { createHederaClient } from "@x402/hedera";
import { type Hex, keccak256 } from "viem";
import { inspectBuyerAccount } from "../purchase/account.ts";
import { recoverWalletPublicKey } from "../purchase/activate.ts";
import { toHederaSignature } from "../purchase/signer.ts";

// The author records a version of their article on HCS from their own wallet. The record is a
// message to the topic whose payer is the author's Hedera account, so the API can tell the author's
// record from anyone else's (the topic has no submit key). The wallet signs only a raw hash; the
// page sends the transaction, as it does for associating the payment token.

type VersionInput = Omit<VersionRecord, "v" | "type">;

/** The topic message for one version, frozen and signed with the author's wallet. */
export async function buildSignedRecord(input: {
  accountId: string;
  topicId: string;
  record: VersionInput;
  publicKey: string;
  signHash: (hash: Hex) => Promise<Hex>;
  network: string;
}): Promise<{ transaction: Transaction; close: () => void }> {
  const account = AccountId.fromString(input.accountId);
  const client = createHederaClient(input.network);
  const publicKey = PublicKey.fromStringECDSA(input.publicKey);
  const transaction = new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(input.topicId))
    .setMessage(encodeVersionRecord(input.record))
    .setTransactionId(TransactionId.generate(account))
    .freezeWith(client);
  await transaction.signWith(publicKey, async (message) =>
    toHederaSignature(await input.signHash(keccak256(message))),
  );
  return { transaction, close: () => client.close() };
}

/**
 * Signs the version record with the wallet, sends it and returns the sequence number HCS gave it.
 * Refuses unless the wallet is the registered payee account: a record from any other account would
 * be rejected by the API anyway, and the signature should not be spent on it.
 */
export async function anchorVersion(input: {
  mirrorUrl: string;
  address: string;
  accountId: string;
  topicId: string;
  record: VersionInput;
  signHash: (hash: Hex) => Promise<Hex>;
  network?: string;
}): Promise<{ sequence: number }> {
  // The token id only fills in a field this check does not use.
  const account = await inspectBuyerAccount(input.mirrorUrl, input.address, "0.0.1");
  if (account.kind === "mirror_unavailable") throw Error("mirror_unavailable");
  if (account.kind === "no_account" || account.accountId !== input.accountId) {
    throw Error("wallet_mismatch");
  }
  if (account.kind === "unsupported_key") throw Error("unsupported_key");
  const publicKey =
    account.kind === "ready"
      ? account.publicKey
      : await recoverWalletPublicKey(input.address, input.signHash);
  const network = input.network ?? "hedera:testnet";
  const { transaction, close } = await buildSignedRecord({ ...input, publicKey, network });
  const client = createHederaClient(network);
  try {
    const response = await transaction.execute(client);
    const receipt = await response.getReceipt(client);
    const sequence = Number(receipt.topicSequenceNumber);
    if (!Number.isSafeInteger(sequence) || sequence < 1) throw Error("no_sequence");
    return { sequence };
  } finally {
    client.close();
    close();
  }
}

export type ConfirmResult =
  | { kind: "sellable" }
  /** The API looked at the record and said no; trying again will not change it. */
  | { kind: "rejected"; reason: string }
  /** The Mirror Node had not shown the record yet when the attempts ran out. */
  | { kind: "pending" };

/**
 * Asks the API to read the record back and make the version sellable. The Mirror Node trails the
 * network by a few seconds, so "not found yet" and "unavailable" are retried; anything else is final.
 */
export async function confirmRecord(
  call: (path: string, init: RequestInit) => Promise<Response>,
  input: { articleId: string; version: number; topicId: string; sequence: number },
  options: { attempts?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<ConfirmResult> {
  const attempts = options.attempts ?? 15;
  const delayMs = options.delayMs ?? 2000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await call(
      `/api/articles/${encodeURIComponent(input.articleId)}/versions/${input.version}/hcs`,
      {
        method: "POST",
        body: JSON.stringify({ topicId: input.topicId, sequence: input.sequence }),
      },
    );
    if (response.ok) return { kind: "sellable" };
    const body = (await response.json().catch(() => ({}))) as { reason?: string; error?: string };
    const waiting = response.status === 503 || body.reason === "message_not_found";
    if (!waiting)
      return { kind: "rejected", reason: body.reason ?? body.error ?? String(response.status) };
    if (attempt < attempts - 1) await sleep(delayMs);
  }
  return { kind: "pending" };
}
