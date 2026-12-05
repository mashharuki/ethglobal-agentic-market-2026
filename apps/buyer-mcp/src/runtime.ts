import { createMirrorClient, resolveSeller } from "@fetchdog/shared";
import { x402Client, x402HTTPClient } from "@x402/fetch";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createApiClient } from "./api/client.ts";
import type { BuyerConfig } from "./config.ts";
import { createSepoliaEnsReader } from "./discovery/ensClient.ts";
import type { createSpendLedger } from "./ledger/spend.ts";
import { assessArticle } from "./tools/assess.ts";
import { type BuyDeps, type BuyInput, buyArticle } from "./tools/buy.ts";
import { type RedeemInput, redeemArticle } from "./tools/redeem.ts";
import { loadSigner, type SignerLoad, signMessage } from "./wallet/signer.ts";

// Wires the buyer's parts to the real services: ENS on Sepolia, the Mirror Node, the FetchDog API
// and the buyer's own key. The stdio MCP server and the live smoke test both use this, so what the
// smoke test exercises is what the MCP tools run.

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)

export type SpendLedger = ReturnType<typeof createSpendLedger>;

export function createBuyerRuntime(config: BuyerConfig, ledger: SpendLedger) {
  const mirror = createMirrorClient(config.mirrorUrl);
  const api = createApiClient(config.apiBaseUrl);
  const resolve = (name: string) =>
    resolveSeller(
      {
        ens: createSepoliaEnsReader(config.sepoliaRpcUrl),
        mirror,
        paymentChainId: PAYMENT_CHAIN_ID,
      },
      name,
    );

  /** The buyer's signer, checked against the account's key once and then reused. */
  let signerLoad: Promise<SignerLoad> | null = null;
  const signerResult = (): Promise<SignerLoad> => {
    if (config.account === null) return Promise.resolve({ ok: false, reason: "invalid_key" });
    signerLoad ??= loadSigner(mirror, {
      accountId: config.account.accountId,
      privateKey: config.account.privateKey,
    });
    return signerLoad;
  };

  return {
    api,
    mirror,
    ledger,
    resolve,
    assess: (input: Parameters<typeof assessArticle>[1]) =>
      assessArticle(
        {
          getPreview: (id, version) => api.getPreview(id, version),
          remainingBudgetAtomic: (budget) => ledger.remaining(budget),
        },
        input,
      ),
    /** Gets a purchased version again without paying: signs a one-time challenge with the buyer's key. */
    redeem(input: RedeemInput) {
      const account = config.account;
      if (account === null) {
        return Promise.resolve({
          stopped: true as const,
          reason: "BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY are not set",
        });
      }
      return redeemArticle(
        {
          api,
          mirror,
          apiOrigin: new URL(config.apiBaseUrl).origin,
          sign: (message) => signMessage(account.privateKey, message),
        },
        input,
      );
    },
    /**
     * Buys one version. `signPayment` and the seller lookup can be replaced (the live scenarios stop
     * before signing, or test a payee that no longer matches); by default it signs with the buyer's key.
     */
    async buy(input: BuyInput, override?: Partial<Pick<BuyDeps, "signPayment" | "resolveSeller">>) {
      if (config.account === null) {
        return {
          stopped: true as const,
          reason: "BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY are not set",
        };
      }
      const client = new x402Client();
      const http = new x402HTTPClient(client);
      return buyArticle(
        {
          api,
          mirror,
          buyerAccountId: config.account.accountId,
          resolveSeller: override?.resolveSeller ?? resolve,
          checkSigner: async () => {
            const result = await signerResult();
            if (!result.ok) return result;
            client.register("hedera:testnet", new ExactHederaScheme(result.signer));
            return { ok: true };
          },
          signPayment: override?.signPayment ?? ((required) => http.createPaymentPayload(required)),
          encodeSignature: (payload) => http.encodePaymentSignatureHeader(payload),
          decodePaymentRequired: (response, body) =>
            http.getPaymentRequiredResponse((name) => response.headers.get(name), body),
          ledger,
          now: () => new Date(),
        },
        input,
      );
    },
  };
}
