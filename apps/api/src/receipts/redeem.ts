import {
  createMirrorClient,
  getAccountEcdsaKey,
  getTokenTransfers,
  type Purchase,
  redeemMessage,
  toMirrorTransactionId,
  verifyHederaEcdsa,
} from "@fetchdog/shared";
import { toPurchase } from "../payments/purchase";
import {
  consumeChallenge,
  type EntitlementRow,
  getChallenge,
  getEntitlementByTransaction,
  getSeller,
  getSettlingOrder,
  getVersion,
  settleOrder,
} from "../storage/d1";
import { getBody } from "../storage/r2";

// Redeeming a purchase (FR-019, research R-08): the buyer gets the same version again, without
// paying, by showing the transaction, a signature from the key that paid, and a one-time challenge.
// Nothing here touches the facilitator, so it works while payments are down (FR-020).
//
// Order of checks, and the answer for each (SC-008):
//   unknown or expired challenge 401 -> challenge already used 409 -> no purchase record 404 ->
//   the transaction bought another version 402 -> another key, or a bad signature 403 -> ok 200.
// The challenge is used up only after the signature is right, so a wrong try does not burn it.

export type RedeemOutcome =
  | { kind: "ok"; purchase: Purchase }
  | {
      kind:
        | "challenge_invalid"
        | "challenge_expired"
        | "challenge_reused"
        | "no_purchase_record"
        | "not_purchased"
        | "different_key"
        | "bad_signature"
        | "server_error";
    };

export interface RedeemDeps {
  db: D1Database;
  bodies: R2Bucket;
  /** Needed only to recover a payment the server did not record. */
  mirror: { url: string; asset: string } | null;
  now: () => Date;
}

/**
 * The server settled a payment but did not record it (a crash between the two). The order saved
 * before settling names the payer; the Mirror Node says whether that transaction really paid this
 * version's author the full price. Only then is the entitlement recorded.
 */
async function recoverEntitlement(
  deps: RedeemDeps,
  transactionId: string,
  articleId: string,
  version: number,
): Promise<EntitlementRow | null> {
  if (deps.mirror === null) return null;
  const [seller, row] = await Promise.all([
    getSeller(deps.db, articleId),
    getVersion(deps.db, articleId, version),
  ]);
  if (seller === null || row === null) return null;
  const mirror = createMirrorClient(deps.mirror.url);
  let found: Awaited<ReturnType<typeof getTokenTransfers>>;
  try {
    found = await getTokenTransfers(mirror, transactionId, deps.mirror.asset);
  } catch {
    return null;
  }
  const price = BigInt(row.priceAtomic);
  if (found === null || !found.success) return null;
  if (!found.transfers.some((t) => t.account === seller.payToAccountId && t.amount === price))
    return null;
  for (const order of await getSettlingOrder(deps.db, articleId, version)) {
    const payer =
      order.recoveryJson === null
        ? null
        : (JSON.parse(order.recoveryJson) as { payer?: string }).payer;
    if (payer === undefined || payer === null) continue;
    if (!found.transfers.some((t) => t.account === payer && t.amount === -price)) continue;
    const key = await getAccountEcdsaKey(mirror, payer).catch(() => null);
    if (key?.kind !== "ecdsa")
      return { buyerAccountId: payer, articleId, version, transactionId, buyerPublicKey: "" };
    const settled = await settleOrder(
      deps.db,
      order,
      transactionId,
      key.publicKey,
      deps.now().toISOString(),
    );
    if (!settled) return null;
    return {
      buyerAccountId: payer,
      articleId,
      version,
      transactionId,
      buyerPublicKey: key.publicKey,
    };
  }
  return null;
}

export async function redeemPurchase(
  deps: RedeemDeps,
  input: { nonce: string; transactionId: string; publicKey: string; signature: string },
): Promise<RedeemOutcome> {
  const challenge = await getChallenge(deps.db, input.nonce);
  if (challenge === null) return { kind: "challenge_invalid" };
  if (challenge.consumedAt !== null) return { kind: "challenge_reused" };
  if (challenge.expiresAt <= deps.now().toISOString()) return { kind: "challenge_expired" };

  let transactionId: string;
  try {
    transactionId = toMirrorTransactionId(input.transactionId);
  } catch {
    return { kind: "no_purchase_record" };
  }
  let entitlement = await getEntitlementByTransaction(deps.db, transactionId);
  if (entitlement === null) {
    entitlement = await recoverEntitlement(
      deps,
      transactionId,
      challenge.articleId,
      challenge.version,
    );
    if (entitlement === null) return { kind: "no_purchase_record" };
  }
  if (entitlement.articleId !== challenge.articleId || entitlement.version !== challenge.version) {
    return { kind: "not_purchased" };
  }
  if (
    entitlement.buyerPublicKey === "" ||
    input.publicKey.toLowerCase().replace(/^0x/, "") !== entitlement.buyerPublicKey
  ) {
    return { kind: "different_key" };
  }
  const message = redeemMessage({
    articleId: challenge.articleId,
    version: challenge.version,
    transactionId,
    origin: challenge.origin,
    nonce: challenge.nonce,
    expiresAt: challenge.expiresAt,
  });
  if (
    !(await verifyHederaEcdsa({
      publicKey: entitlement.buyerPublicKey,
      message,
      signature: input.signature,
    }))
  ) {
    return { kind: "bad_signature" };
  }
  if ((await consumeChallenge(deps.db, challenge.nonce, deps.now().toISOString())) !== "consumed") {
    return { kind: "challenge_reused" };
  }

  const version = await getVersion(deps.db, challenge.articleId, challenge.version);
  if (version === null) return { kind: "server_error" };
  let markdown: string | null;
  try {
    markdown = await getBody(deps.bodies, version.bodyR2Key, version.bodySha256);
  } catch {
    markdown = null;
  }
  return markdown === null
    ? { kind: "server_error" }
    : { kind: "ok", purchase: toPurchase(version, markdown, transactionId) };
}
