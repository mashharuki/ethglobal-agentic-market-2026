import {
  getHcsMessage,
  type MirrorClient,
  type Preview,
  type Purchase,
  PurchaseSchema,
  parseVersionRecord,
  type SellerResolution,
  toMirrorTransactionId,
} from "@fetchdog/shared";
import type { PaymentPayload, PaymentRequired } from "@x402/fetch";
import type { ApiClient } from "../api/client.ts";
import type { SpendEntry } from "../ledger/spend.ts";
import { preflight } from "../wallet/preflight.ts";
import { checkCitation, extractQuotableLine } from "./citation.ts";

// `buy_article`: name -> identity -> quote -> preflight -> sign -> pay -> check what came back.
// Nothing is signed unless every check passes (FR-016); the quote is the order the API fixed
// before payment, and the price must be exactly the one shown before buying.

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
  | (Purchase & { citation: { quote: string | null; verified: boolean; reason?: string } })
  | { stopped: true; reason: string; checks?: { check: string; detail: string }[] };

const stop = (reason: string, checks?: { check: string; detail: string }[]): BuyResult => ({
  stopped: true,
  reason,
  ...(checks && { checks }),
});

/** The recorded hash on HCS for this version, or null if it cannot be read or does not match. */
async function hcsHashMatches(mirror: MirrorClient, preview: Preview, purchase: Purchase) {
  try {
    const message = await getHcsMessage(mirror, purchase.hcs.topicId, purchase.hcs.sequence);
    const record = message === null ? null : parseVersionRecord(message.message);
    return (
      record !== null &&
      record.articleId === preview.id &&
      record.version === preview.version &&
      record.bodySha256 === purchase.bodySha256
    );
  } catch {
    return false;
  }
}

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

  const quoteLine = extractQuotableLine(purchase.markdown);
  const hashOk =
    purchase.bodySha256 === preview.bodySha256 &&
    (await hcsHashMatches(deps.mirror, preview, purchase));
  if (quoteLine === null) {
    return { ...purchase, citation: { quote: null, verified: false, reason: "no_quotable_line" } };
  }
  const cited = await checkCitation({
    markdown: purchase.markdown,
    expectedSha256: preview.bodySha256,
    quote: quoteLine,
  });
  const verified = cited.ok && hashOk;
  return {
    ...purchase,
    citation: {
      quote: quoteLine,
      verified,
      ...(!verified && { reason: cited.ok ? "hcs_record_mismatch" : cited.reason }),
    },
  };
}
