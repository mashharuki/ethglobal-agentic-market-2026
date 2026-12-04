import { createMirrorClient } from "@fetchdog/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig } from "./config";
import { createSepoliaEnsReader } from "./discovery/ensClient";
import { resolveSeller } from "./discovery/resolveSeller";

// FetchDog buyer MCP (stdio, runs on the developer's PC).
// Tools: resolve_seller now; assess_article, buy_article (US1) and redeem_article (US4) follow.
const config = loadConfig(process.env);
const server = new McpServer({ name: "fetchdog-buyer", version: "0.0.0" });

const PAYMENT_CHAIN_ID = 296; // Hedera Testnet as an EVM chain id (ENSIP-11 coin type)

server.registerTool(
  "resolve_seller",
  {
    description:
      "Resolve a seller's ENS name to its sales endpoint, payee, payment asset and agent identity. Values are read from ENS every time.",
    inputSchema: { ensName: z.string() },
  },
  async ({ ensName }) => {
    const result = await resolveSeller(
      {
        ens: createSepoliaEnsReader(config.sepoliaRpcUrl),
        mirror: createMirrorClient(config.mirrorUrl),
        paymentChainId: PAYMENT_CHAIN_ID,
      },
      ensName,
    );
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
);

await server.connect(new StdioServerTransport());
