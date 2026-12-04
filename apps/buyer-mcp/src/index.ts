import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// FetchDog buyer MCP (stdio, runs on the developer's PC).
// Tools (resolve_seller, assess_article, buy_article, redeem_article) are added in US1/US4.
const server = new McpServer({ name: "fetchdog-buyer", version: "0.0.0" });

await server.connect(new StdioServerTransport());
