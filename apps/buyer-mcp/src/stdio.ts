import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createMirrorClient, LocalFactsSchema } from "@fetchdog/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { x402Client, x402HTTPClient } from "@x402/fetch";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { z } from "zod";
import { createApiClient } from "./api/client.ts";
import { loadConfig } from "./config.ts";
import { createSepoliaEnsReader } from "./discovery/ensClient.ts";
import { resolveSeller } from "./discovery/resolveSeller.ts";
import { createFileSpendStore, createSpendLedger } from "./ledger/spend.ts";
import { assessArticle } from "./tools/assess.ts";
import { buyArticle } from "./tools/buy.ts";
import { loadSigner, type SignerLoad } from "./wallet/signer.ts";

// FetchDog buyer MCP (stdio, runs on the developer's PC). The developer's code and error text stay
// here: the tools take structured facts, and only searches and public lookups go out (FR-008).
// Tools: resolve_seller, search_articles, assess_article, buy_article. redeem_article follows (US4).

const config = loadConfig(process.env);
const server = new McpServer({ name: "fetchdog-buyer", version: "0.0.0" });

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)
const mirror = createMirrorClient(config.mirrorUrl);
const api = createApiClient(config.apiBaseUrl);
const ledger = createSpendLedger(
  createFileSpendStore(config.spendLogPath, { readFile, appendFile, mkdir, dirname }),
);
const resolve = (name: string) =>
  resolveSeller(
    {
      ens: createSepoliaEnsReader(config.sepoliaRpcUrl),
      mirror,
      paymentChainId: PAYMENT_CHAIN_ID,
    },
    name,
  );

const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});

server.registerTool(
  "resolve_seller",
  {
    description:
      "Resolve a seller's ENS name to its sales endpoint, payee, payment asset and agent identity. Values are read from ENS every time.",
    inputSchema: { ensName: z.string() },
  },
  async ({ ensName }) => text(await resolve(ensName)),
);

server.registerTool(
  "search_articles",
  {
    description:
      "Search public article previews (verification conditions, version, price). Send search terms only, never source code or error text.",
    inputSchema: { query: z.string().max(200) },
  },
  async ({ query }) => text({ articles: await api.searchArticles(query) }),
);

server.registerTool(
  "assess_article",
  {
    description:
      "Compare structured facts about the developer's problem with an article's verification conditions and return one of answer_free, ask_one, buy or skip, with reasons. Call this before buy_article. Nothing is paid or signed here.",
    inputSchema: {
      facts: z.object(LocalFactsSchema.shape),
      articleId: z.string(),
      version: z.number().int().min(1),
      budgetAtomic: z.string().regex(/^[0-9]+$/),
    },
  },
  async (input) =>
    text(
      await assessArticle(
        {
          getPreview: (id, version) => api.getPreview(id, version),
          remainingBudgetAtomic: (budget) => ledger.remaining(budget),
        },
        input,
      ),
    ),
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

server.registerTool(
  "buy_article",
  {
    description:
      "Buy one article version for the seller named in its ENS records. Signs only if the name, identity, payee, asset, price and budget all check out; otherwise returns the reason and signs nothing. Call assess_article first.",
    inputSchema: {
      articleId: z.string(),
      version: z.number().int().min(1),
      maxAmountAtomic: z.string().regex(/^[0-9]+$/),
      budgetAtomic: z
        .string()
        .regex(/^[0-9]+$/)
        .optional(),
    },
  },
  async (input) => {
    if (config.account === null) {
      return text({ stopped: true, reason: "BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY are not set" });
    }
    const buyerAccountId = config.account.accountId;
    const client = new x402Client();
    const http = new x402HTTPClient(client);
    return text(
      await buyArticle(
        {
          api,
          mirror,
          buyerAccountId,
          resolveSeller: resolve,
          checkSigner: async () => {
            const result = await signerResult();
            if (!result.ok) return result;
            client.register("hedera:testnet", new ExactHederaScheme(result.signer));
            return { ok: true };
          },
          signPayment: (required) => http.createPaymentPayload(required),
          encodeSignature: (payload) => http.encodePaymentSignatureHeader(payload),
          decodePaymentRequired: (response, body) =>
            http.getPaymentRequiredResponse((name) => response.headers.get(name), body),
          ledger,
          now: () => new Date(),
        },
        input,
      ),
    );
  },
);

await server.connect(new StdioServerTransport());
