import { normalizeAccountId } from "@fetchdog/shared";
import { encodePaymentRequiredHeader } from "@x402/core/http";
import type { x402ResourceServer } from "@x402/core/server";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";
import type { PaymentConfig } from "../config";
import {
  createOrder,
  expireStaleOrders,
  getOpenQuote,
  getSeller,
  getVersion,
  hasEntitlement,
  type OrderRow,
  type VersionRow,
} from "../storage/d1";

// A quote is an order: the buyer, the version, the hash, the price, the asset, the network and
// the payee are all fixed in D1 before anything is signed (FR-017, data-model "Order").

/** How long a quote may sit unpaid before the buyer's slot for this version is freed. */
const QUOTE_TTL_MS = 10 * 60 * 1000;
/** `maxTimeoutSeconds` of the payment requirements: how long a signed payment stays valid. */
const PAYMENT_TIMEOUT_SECONDS = 120;

export type QuoteOutcome =
  | { kind: "quote"; order: OrderRow; paymentRequired: PaymentRequired; header: string }
  | { kind: "invalid_buyer" }
  | { kind: "not_found" }
  | { kind: "conflict"; error: "order_in_progress" | "already_purchased" };

export interface PaymentContext {
  db: D1Database;
  config: PaymentConfig;
  server: x402ResourceServer;
  now: () => Date;
}

/** Requirements for an existing order, rebuilt from the order row only (never from the request). */
export async function requirementsFor(
  server: x402ResourceServer,
  order: OrderRow,
): Promise<PaymentRequirements> {
  const [requirements] = await server.buildPaymentRequirements({
    scheme: "exact",
    network: order.network as `${string}:${string}`,
    payTo: order.payTo,
    price: { asset: order.asset, amount: order.priceAtomic },
    maxTimeoutSeconds: PAYMENT_TIMEOUT_SECONDS,
    extra: { orderId: order.id },
  });
  if (requirements === undefined) throw new Error("no payment requirements for the order");
  return requirements;
}

export async function paymentRequiredFor(
  server: x402ResourceServer,
  order: OrderRow,
  resourceUrl: string,
  error?: string,
): Promise<{ paymentRequired: PaymentRequired; header: string }> {
  const paymentRequired = await server.createPaymentRequiredResponse(
    [await requirementsFor(server, order)],
    { url: resourceUrl },
    error,
  );
  return { paymentRequired, header: encodePaymentRequiredHeader(paymentRequired) };
}

const isSellable = (version: VersionRow | null): version is VersionRow =>
  version !== null && version.state === "sellable";

export async function createQuote(
  ctx: PaymentContext,
  input: { articleId: string; version: number; buyer: string; resourceUrl: string },
): Promise<QuoteOutcome> {
  let buyerAccountId: string;
  try {
    buyerAccountId = normalizeAccountId(input.buyer);
  } catch {
    return { kind: "invalid_buyer" };
  }
  const [version, seller] = await Promise.all([
    getVersion(ctx.db, input.articleId, input.version),
    getSeller(ctx.db, input.articleId),
  ]);
  if (!isSellable(version) || seller === null || seller.articleStatus !== "published") {
    return { kind: "not_found" };
  }
  if (await hasEntitlement(ctx.db, buyerAccountId, input.articleId, input.version)) {
    return { kind: "conflict", error: "already_purchased" };
  }
  const now = ctx.now();
  await expireStaleOrders(
    ctx.db,
    buyerAccountId,
    input.articleId,
    input.version,
    new Date(now.getTime() - QUOTE_TTL_MS).toISOString(),
  );
  // A quote that was taken and not paid is offered again, not blocked for ten minutes: only a
  // payment moves an order forward, so this cannot cause a second transfer.
  const open = await getOpenQuote(ctx.db, buyerAccountId, input.articleId, input.version);
  const order =
    open ??
    (await createOrder(ctx.db, {
      id: crypto.randomUUID(),
      buyerAccountId,
      articleId: input.articleId,
      version: input.version,
      bodySha256: version.bodySha256,
      priceAtomic: version.priceAtomic,
      asset: ctx.config.asset,
      network: ctx.config.network,
      payTo: seller.payToAccountId,
      createdAt: now.toISOString(),
    })) ??
    (await getOpenQuote(ctx.db, buyerAccountId, input.articleId, input.version));
  if (order === null) return { kind: "conflict", error: "order_in_progress" };
  return {
    kind: "quote",
    order,
    ...(await paymentRequiredFor(ctx.server, order, input.resourceUrl)),
  };
}
