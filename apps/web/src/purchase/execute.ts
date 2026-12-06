import {
  type BuyDeps,
  type BuyResult,
  buyArticle,
  createApiClient,
  createEnsReader,
  createMirrorClient,
  resolveSeller,
} from "@fetchdog/shared";
import { x402Client } from "@x402/core/client";
import { x402HTTPClient } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createPublicClient, type Hex, http } from "viem";
import { sepolia } from "viem/chains";

import { createWalletHederaSigner } from "./signer.ts";

// Both wallet modes use the same ENS resolution, x402 quote and receipt checks.
const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)
const HEDERA_TESTNET = "hedera:testnet";

export interface WalletPurchase {
  articleId: string;
  version: number;
  priceAtomic: string;
  account: { accountId: string; publicKey: string };
  onPreflight: NonNullable<BuyDeps["onPreflight"]>;
  signHash: (hash: Hex) => Promise<Hex>;
}

export function executeWalletPurchase(
  input: WalletPurchase,
  config: { mirrorUrl: string; sepoliaRpcUrl: string; apiBaseUrl: string },
  apiFetch: typeof fetch = (request, init) => fetch(request, init),
): Promise<BuyResult> {
  const mirror = createMirrorClient(config.mirrorUrl);
  const ens = createEnsReader(
    createPublicClient({ chain: sepolia, transport: http(config.sepoliaRpcUrl) }),
  );
  const signer = createWalletHederaSigner({
    accountId: input.account.accountId,
    publicKey: input.account.publicKey,
    signHash: input.signHash,
  });
  const client = new x402Client();
  const payments = new x402HTTPClient(client);
  return buyArticle(
    {
      api: createApiClient(config.apiBaseUrl, apiFetch),
      mirror,
      buyerAccountId: input.account.accountId,
      resolveSeller: (name) =>
        resolveSeller({ ens, mirror, paymentChainId: PAYMENT_CHAIN_ID }, name),
      checkSigner: async () => {
        client.register(HEDERA_TESTNET, new ExactHederaScheme(signer));
        return { ok: true };
      },
      onPreflight: input.onPreflight,
      signPayment: (required) => {
        // preflight checks accepts[0]. Do not hand other, unverified offers to the signer.
        const offer = required.accepts[0];
        if (!offer || offer.extra?.feePayer === input.account.accountId)
          throw Error("Invalid facilitator fee payer");
        return payments.createPaymentPayload({ ...required, accepts: [offer] });
      },
      encodeSignature: (payload) => payments.encodePaymentSignatureHeader(payload),
      decodePaymentRequired: (response, body) =>
        payments.getPaymentRequiredResponse((name) => response.headers.get(name), body),
      ledger: { remaining: async (budget) => BigInt(budget), record: async () => {} },
      now: () => new Date(),
    },
    { articleId: input.articleId, version: input.version, maxAmountAtomic: input.priceAtomic },
  );
}
