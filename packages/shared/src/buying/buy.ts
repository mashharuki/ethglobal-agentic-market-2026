import type { PaymentPayload, PaymentRequired } from "@x402/core/types";
import { type MirrorClient, toMirrorTransactionId } from "../mirror.ts";
import { type Purchase, PurchaseSchema, type SellerResolution } from "../schemas.ts";
import type { ApiClient } from "./api-client.ts";
import { preflight } from "./preflight.ts";
import { type CitationResult, verifyPurchase } from "./verify.ts";

/** One line of the buyer's spend ledger (the ledger itself lives with the buyer). */
export interface SpendEntry {
  orderId: string;
  articleId: string;
  version: number;
  amountAtomic: string;
  transactionId: string;
  at: string;
}

// `buy_article`: name -> identity -> quote -> preflight -> sign -> pay -> check what came back.
// Nothing is signed unless every check passes (FR-016); the quote is the order the API fixed
// before payment, and the price must be exactly the one shown before buying.

export interface PreflightReceipt {
  ensPayee: string;
  registryWalletMatches: boolean;
  quotePayee: string;
  asset: string;
  amount: string;
  ok: boolean;
}
export interface BuyDeps {
  api: ApiClient;
  mirror: MirrorClient;
  buyerAccountId: string;
  resolveSeller(
    ensName: string,
  ): Promise<
    | { kind: "resolved"; resolution: SellerResolution }
    | { kind: "incomplete"; missing: string[] }
    | { kind: "invalid_name" }
  >;
  onPreflight?(receipt: PreflightReceipt): void;
  /** Fails with a reason when the buyer's key cannot be used (R-15). Called before signing. */
  checkSigner(): Promise<{ ok: true } | { ok: false; reason: string }>;
  /** Signs a payment for the 402. Called only after every check has passed. */
  signPayment(required: PaymentRequired): Promise<PaymentPayload>;
  encodeSignature(payload: PaymentPayload): Record<string, string>;
  decodePaymentRequired(response: Response, body: unknown): PaymentRequired;
  ledger: {
    remaining(budgetAtomic: string): Promise<bigint>;
    record(entry: SpendEntry): Promise<void>;
  };
  now(): Date;
}

export interface BuyInput {
  articleId: string;
  version: number;
  maxAmountAtomic: string;
  /** Total budget the developer gave for this task; defaults to maxAmountAtomic. */
  budgetAtomic?: string;
}

export type BuyResult =
  | (Purchase & { citation: CitationResult; previewSha256: string })
  | { stopped: true; reason: string; checks?: { check: string; detail: string }[] };

const stop = (reason: string, checks?: { check: string; detail: string }[]): BuyResult => ({
  stopped: true,
  reason,
  ...(checks && { checks }),
});

export async function buyArticle(deps: BuyDeps, input: BuyInput): Promise<BuyResult> {
  const preview = await deps.api.getPreview(input.articleId, input.version);
  if (preview === null) return stop("the article version is not available for sale");

  const resolved = await deps.resolveSeller(preview.sellerEnsName);
  if (resolved.kind === "invalid_name") return stop("the seller's ENS name is not valid");
  if (resolved.kind === "incomplete") {
    return stop(`the seller's ENS name is missing records: ${resolved.missing.join(", ")}`);
  }

  const signer = await deps.checkSigner();
  if (!signer.ok) return stop(`the buyer's key cannot be used: ${signer.reason}`);

  const quote = await deps.api.requestQuote(input.articleId, input.version, deps.buyerAccountId);
  if (quote.status === 409) {
    // The API refuses a second quote for a version this account already holds, and while a payment
    // for it is still being settled. Say which, and what to do: it is not the seller declining.
    const body = (await quote
      .clone()
      .json()
      .catch(() => null)) as { error?: unknown } | null;
    if (body?.error === "already_purchased") {
      return stop(
        "this account already bought this version, so nothing was charged. Fetch it again with redeem_article, using the transaction id of the earlier purchase",
      );
    }
    if (body?.error === "order_in_progress") {
      return stop(
        "a payment for this version from this account is still being settled. Wait a moment and check again before buying",
      );
    }
  }
  if (quote.status !== 402) return stop(`the seller did not offer a quote (${quote.status})`);
  let required: PaymentRequired;
  try {
    required = deps.decodePaymentRequired(quote, await quote.clone().json());
  } catch {
    return stop("the 402 response could not be read");
  }
  const accepted = required.accepts[0];
  const orderId = (accepted?.extra as { orderId?: unknown } | undefined)?.orderId;
  if (accepted === undefined || typeof orderId !== "string") {
    return stop("the 402 response has no order-bound payment requirement");
  }

  const checks = await preflight(
    { mirror: deps.mirror },
    {
      resolution: resolved.resolution,
      requirement: {
        asset: accepted.asset,
        amount: accepted.amount,
        payTo: accepted.payTo,
        network: accepted.network,
      },
      expectedPriceAtomic: preview.priceAtomic,
      buyerAccountId: deps.buyerAccountId,
      maxAmountAtomic: input.maxAmountAtomic,
      remainingBudgetAtomic: (
        await deps.ledger.remaining(input.budgetAtomic ?? input.maxAmountAtomic)
      ).toString(),
    },
  );
  deps.onPreflight?.({
    ensPayee: resolved.resolution.payTo.hederaAccountId,
    registryWalletMatches: resolved.resolution.identity.walletMatchesPayTo,
    quotePayee: accepted.payTo,
    asset: accepted.asset,
    amount: accepted.amount,
    ok: checks.ok,
  });
  if (!checks.ok) return stop("a check before signing failed; nothing was signed", checks.failed);

  const signed = await deps.signPayment(required);
  const response = await deps.api.pay(
    input.articleId,
    input.version,
    deps.buyerAccountId,
    orderId,
    deps.encodeSignature(signed),
  );
  if (response.status !== 200) {
    return stop(
      `the payment was not completed (${response.status}); check the order before retrying`,
    );
  }
  const purchase = PurchaseSchema.parse(await response.json());
  await deps.ledger.record({
    orderId,
    articleId: purchase.articleId,
    version: purchase.version,
    amountAtomic: accepted.amount,
    transactionId: toMirrorTransactionId(purchase.transactionId),
    at: deps.now().toISOString(),
  });

  return {
    ...purchase,
    previewSha256: preview.bodySha256,
    citation: await verifyPurchase(deps.mirror, purchase, preview.bodySha256),
  };
}
