import type { Purchase } from "@fetchdog/shared";
import {
  createMirrorClient,
  getAccountEcdsaKey,
  normalizeAccountId,
  toMirrorTransactionId,
} from "@fetchdog/shared";
import { decodePaymentSignatureHeader, encodePaymentResponseHeader } from "@x402/core/http";
import type { PaymentPayload, SettleResponse } from "@x402/core/types";
import { FacilitatorTimeoutError, SettleError } from "@x402/core/types";
import { advanceOrder, getOrder, getVersion, type OrderRow, settleOrder } from "../storage/d1";
import { getBody } from "../storage/r2";
import { type PaymentContext, paymentRequiredFor, requirementsFor } from "./quote";

// Paying for a quoted order (research R-13):
//   verify -> prepare the body and check its hash -> save recovery facts -> settle -> record the
//   settlement and the entitlement together -> return the body.
// Nothing is settled unless the body is ready and still matches its recorded hash, and the body
// is returned only after the settlement is confirmed (FR-017).

export type PayOutcome =
  | { kind: "paid"; purchase: Purchase; responseHeader: string }
  | { kind: "payment_required"; header: string; body: { error: string } }
  | { kind: "conflict"; error: "order_in_progress" | "already_settled" | "quote_changed" }
  | { kind: "bad_request"; error: string }
  | { kind: "not_found" }
  | { kind: "unavailable"; error: string }
  | { kind: "server_error" };

export interface PayInput {
  articleId: string;
  version: number;
  orderId: string;
  signature: string;
  resourceUrl: string;
  bodies: R2Bucket;
}

/** No answer from the facilitator at all: the payment may or may not have been made. */
const isIndeterminate = (error: unknown): boolean =>
  error instanceof FacilitatorTimeoutError ||
  error instanceof TypeError ||
  (error instanceof Error && error.name === "AbortError");

async function paymentRequired(
  ctx: PaymentContext,
  order: OrderRow,
  input: PayInput,
  error: string,
): Promise<PayOutcome> {
  const { header } = await paymentRequiredFor(ctx.server, order, input.resourceUrl, error);
  return { kind: "payment_required", header, body: { error } };
}

const fail = async (ctx: PaymentContext, order: OrderRow, from: OrderRow["state"]) => {
  await advanceOrder(ctx.db, order.id, from, "failed");
};

export async function payForOrder(ctx: PaymentContext, input: PayInput): Promise<PayOutcome> {
  const order = await getOrder(ctx.db, input.orderId);
  if (order === null || order.articleId !== input.articleId || order.version !== input.version) {
    return { kind: "not_found" };
  }
  if (order.state === "settled") return { kind: "conflict", error: "already_settled" };
  if (order.state !== "quoted") return { kind: "conflict", error: "order_in_progress" };

  // The quote must still describe the version being sold.
  const version = await getVersion(ctx.db, order.articleId, order.version);
  if (
    version === null ||
    version.state !== "sellable" ||
    version.priceAtomic !== order.priceAtomic ||
    version.bodySha256 !== order.bodySha256
  ) {
    await fail(ctx, order, "quoted");
    return { kind: "conflict", error: "quote_changed" };
  }

  let payload: PaymentPayload;
  try {
    payload = decodePaymentSignatureHeader(input.signature);
  } catch {
    return { kind: "bad_request", error: "invalid_payment_signature" };
  }
  const requirements = await requirementsFor(ctx.server, order);
  if (ctx.server.findMatchingRequirements([requirements], payload) === undefined) {
    return paymentRequired(ctx, order, input, "payment_requirements_mismatch");
  }

  // The key that will check the buyer's later signature (redeem). Not usable -> stop before paying.
  const mirror = createMirrorClient(ctx.config.mirrorUrl);
  let buyerKey: Awaited<ReturnType<typeof getAccountEcdsaKey>>;
  try {
    buyerKey = await getAccountEcdsaKey(mirror, order.buyerAccountId);
  } catch {
    return { kind: "unavailable", error: "mirror_node_unavailable" };
  }
  if (buyerKey?.kind !== "ecdsa") {
    return paymentRequired(ctx, order, input, "buyer_key_unsupported");
  }

  // 1. Verify with the facilitator (nothing moves yet).
  let verified: Awaited<ReturnType<typeof ctx.server.verifyPayment>>;
  try {
    verified = await ctx.server.verifyPayment(payload, requirements);
  } catch {
    await fail(ctx, order, "quoted");
    return { kind: "unavailable", error: "facilitator_unavailable" };
  }
  if (!verified.isValid) return paymentRequired(ctx, order, input, "payment_invalid");
  let payer: string | null = null;
  try {
    payer = verified.payer === undefined ? null : normalizeAccountId(verified.payer);
  } catch {
    payer = null;
  }
  if (payer !== order.buyerAccountId) return paymentRequired(ctx, order, input, "payer_mismatch");

  // Only one request gets past this point for an order.
  if (!(await advanceOrder(ctx.db, order.id, "quoted", "verified"))) {
    return { kind: "conflict", error: "order_in_progress" };
  }

  // 2. Prepare the body and check its hash. If it cannot be delivered, nothing is charged.
  let markdown: string | null;
  try {
    markdown = await getBody(input.bodies, version.bodyR2Key, version.bodySha256);
  } catch {
    markdown = null;
  }
  if (markdown === null) {
    await fail(ctx, order, "verified");
    return { kind: "server_error" };
  }

  // 3. Save what is needed to recover if the response is lost, then settle.
  const recovery = JSON.stringify({
    payer,
    amount: order.priceAtomic,
    payTo: order.payTo,
    asset: order.asset,
    network: order.network,
    preparedAt: ctx.now().toISOString(),
  });
  if (!(await advanceOrder(ctx.db, order.id, "verified", "settling", recovery))) {
    return { kind: "conflict", error: "order_in_progress" };
  }
  let settlement: SettleResponse;
  try {
    settlement = await ctx.server.settlePayment(payload, requirements);
  } catch (error) {
    if (isIndeterminate(error)) {
      // The payment may have gone through. The order stays `settling` and keeps the buyer's slot,
      // so a second quote cannot cause a second payment.
      return { kind: "unavailable", error: "settlement_unconfirmed" };
    }
    await fail(ctx, order, "settling");
    if (error instanceof SettleError) {
      return paymentRequired(ctx, order, input, "settlement_failed");
    }
    return { kind: "unavailable", error: "facilitator_unavailable" };
  }
  if (!settlement.success) {
    await fail(ctx, order, "settling");
    return paymentRequired(ctx, order, input, "settlement_failed");
  }

  // 4. Record the settlement and the entitlement in one step, then return the body.
  const transactionId = toMirrorTransactionId(settlement.transaction);
  const recorded = await settleOrder(
    ctx.db,
    order,
    transactionId,
    buyerKey.publicKey,
    ctx.now().toISOString(),
  );
  if (!recorded) {
    // The money moved but the record did not land. Never log the payload; say so and still
    // deliver what was paid for.
    console.error(
      JSON.stringify({ level: "error", event: "settle_record_failed", orderId: order.id }),
    );
  }
  return {
    kind: "paid",
    purchase: {
      articleId: order.articleId,
      version: order.version,
      markdown,
      bodySha256: order.bodySha256,
      transactionId,
      hcs: {
        topicId: version.hcsTopicId ?? "",
        sequence: version.hcsSequence ?? 0,
        ...(version.hcsConsensusTimestamp !== null && {
          consensusTimestamp: version.hcsConsensusTimestamp,
        }),
      },
    },
    responseHeader: encodePaymentResponseHeader(settlement),
  };
}
