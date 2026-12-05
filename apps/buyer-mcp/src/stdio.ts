import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { LocalFactsSchema } from "@fetchdog/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig } from "./config.ts";
import { createFileSpendStore, createSpendLedger } from "./ledger/spend.ts";
import { createBuyerRuntime } from "./runtime.ts";

// FetchDog buyer MCP (stdio, runs on the developer's PC). The developer's code and error text stay
// here: the tools take structured facts, and only searches and public lookups go out (FR-008).
// Tools: resolve_seller, search_articles, assess_article, buy_article, redeem_article.

const config = loadConfig(process.env);
const server = new McpServer({ name: "fetchdog-buyer", version: "0.0.0" });
const buyer = createBuyerRuntime(
  config,
  createSpendLedger(
    createFileSpendStore(config.spendLogPath, { readFile, appendFile, mkdir, dirname }),
  ),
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
  async ({ ensName }) => text(await buyer.resolve(ensName)),
);

server.registerTool(
  "search_articles",
  {
    description:
      "Search public article previews (verification conditions, version, price). Send search terms only, never source code or error text.",
    inputSchema: { query: z.string().max(200) },
  },
  async ({ query }) => text({ articles: await buyer.api.searchArticles(query) }),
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
  async (input) => text(await buyer.assess(input)),
);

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
  async (input) => text(await buyer.buy(input)),
);

server.registerTool(
  "redeem_article",
  {
    description:
      "Get an article version you already bought again, without paying: proves the purchase with the transaction and a signature from your own key. Use it when a purchase was cut off before the body arrived. Nothing is spent.",
    inputSchema: {
      articleId: z.string(),
      version: z.number().int().min(1),
      transactionId: z.string(),
    },
  },
  async (input) => text(await buyer.redeem(input)),
);

await server.connect(new StdioServerTransport());
