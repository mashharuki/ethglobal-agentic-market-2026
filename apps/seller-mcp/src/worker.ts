import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { z } from "zod";
import { createGuard } from "./guard";
import { getPreviewTool, getQuoteTool } from "./tools/preview";

// FetchDog seller MCP (Cloudflare Workers, Streamable HTTP at /mcp). It answers questions about one
// author's articles from the public previews only. It holds no wallet, signs nothing and cannot
// spend (FR-022). `ask_scope` is added by T049.

const MAX_REQUEST_BYTES = 32 * 1024;
const REQUESTS_PER_MINUTE = 60;

type Env = CloudflareBindings & { API_BASE_URL?: string; ALLOWED_ORIGINS?: string };

const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});

export class SellerMcp extends McpAgent<Env> {
  server = new McpServer({ name: "fetchdog-seller", version: "0.0.0" });

  async init() {
    const deps = {
      apiBaseUrl: this.env.API_BASE_URL ?? "",
      fetch: (url: string) => fetch(url),
    };
    this.server.registerTool(
      "get_preview",
      {
        description:
          "Public preview of an article version: verification conditions, price, version and the HCS record. Never includes the paid body.",
        inputSchema: { articleId: z.string(), version: z.number().int().min(1).optional() },
      },
      async (input) => json(await getPreviewTool(deps, input)),
    );
    this.server.registerTool(
      "get_quote",
      {
        description:
          "The price of an article version and the URL of its paid content. The payment is made by the buyer against that URL, not here.",
        inputSchema: { articleId: z.string(), version: z.number().int().min(1) },
      },
      async (input) => json(await getQuoteTool(deps, input)),
    );
  }
}

const mcp = SellerMcp.serve("/mcp", { binding: "SellerMcp" });
let guard: ReturnType<typeof createGuard> | null = null;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname !== "/mcp") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    guard ??= createGuard({
      allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ""),
      maxBytes: MAX_REQUEST_BYTES,
      limit: REQUESTS_PER_MINUTE,
      windowMs: 60_000,
      now: () => Date.now(),
    });
    const checked = await guard.check(request);
    return checked.ok ? mcp.fetch(checked.request, env, ctx) : checked.response;
  },
};
