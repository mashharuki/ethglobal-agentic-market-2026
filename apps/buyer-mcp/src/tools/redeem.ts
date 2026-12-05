import {
  type MirrorClient,
  type Purchase,
  PurchaseSchema,
  redeemMessage,
  toMirrorTransactionId,
} from "@fetchdog/shared";
import type { ApiClient } from "../api/client.ts";
import { type CitationResult, verifyPurchase } from "./verify.ts";

// `redeem_article`: get a version again, without paying, after a purchase (US4). The buyer proves it
// paid with the transaction and a signature over a one-time challenge. The buyer signs only a text
// it can rebuild itself from what it knows (the version, the transaction, the service's origin, the
// nonce and its expiry), never whatever the server sends (research R-08). Nothing is spent.

export interface RedeemDeps {
  api: ApiClient;
  mirror: MirrorClient;
  /** The origin of the API the buyer talks to (the challenge must be for this service). */
  apiOrigin: string;
  /** Signs with the buyer's key. null if the key cannot sign. */
  sign(message: string): { signature: string; publicKey: string } | null;
}

export interface RedeemInput {
  articleId: string;
  version: number;
  transactionId: string;
}

export type RedeemResult =
  | (Purchase & { citation: CitationResult })
  | { stopped: true; reason: string };

const REASONS: Record<number, string> = {
  401: "the challenge expired or is not valid; ask again",
  402: "this transaction did not buy this version",
  403: "the key that signed is not the key that paid, or the signature is wrong",
  404: "the seller has no purchase record for this transaction",
  409: "this challenge was already used; ask for a new one",
};

const stop = (reason: string): RedeemResult => ({ stopped: true, reason });

export async function redeemArticle(deps: RedeemDeps, input: RedeemInput): Promise<RedeemResult> {
  let transactionId: string;
  try {
    transactionId = toMirrorTransactionId(input.transactionId);
  } catch {
    return stop("the transaction id is not valid");
  }
  const asked = await deps.api.requestChallenge(input.articleId, input.version, transactionId);
  if (!asked.ok) return stop(`no challenge was issued (${asked.status})`);
  const challenge = (await asked.json().catch(() => null)) as {
    nonce?: unknown;
    message?: unknown;
    expiresAt?: unknown;
  } | null;
  if (
    challenge === null ||
    typeof challenge.nonce !== "string" ||
    typeof challenge.message !== "string" ||
    typeof challenge.expiresAt !== "string"
  ) {
    return stop("the challenge could not be read");
  }

  const expected = redeemMessage({
    articleId: input.articleId,
    version: input.version,
    transactionId,
    origin: deps.apiOrigin,
    nonce: challenge.nonce,
    expiresAt: challenge.expiresAt,
  });
  if (challenge.message !== expected) {
    return stop("the challenge text is not the one expected for this version; nothing was signed");
  }
  const signed = deps.sign(expected);
  if (signed === null) return stop("the buyer's key cannot sign");

  const response = await deps.api.redeem({
    nonce: challenge.nonce,
    transactionId,
    publicKey: signed.publicKey,
    signature: signed.signature,
  });
  if (response.status !== 200) {
    return stop(REASONS[response.status] ?? `the redeem was refused (${response.status})`);
  }
  const purchase = PurchaseSchema.parse(await response.json());
  return { ...purchase, citation: await verifyPurchase(deps.mirror, purchase) };
}
