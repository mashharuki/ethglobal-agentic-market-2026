import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { z } from "zod";
import { corsHeaders, preflightHeaders } from "./cors";
import { createGuard } from "./guard";
import { answerScope } from "./tools/askScope";
import { getPreviewTool, getQuoteTool } from "./tools/preview";

// FetchDog seller MCP (Cloudflare Workers, Streamable HTTP at /mcp). It answers questions about one
// author's articles from the public previews only. It holds no wallet, signs nothing and cannot
// spend (FR-022).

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
          "Public preview of an article version: topics and a free excerpt or legacy verification conditions, price, version and the HCS record. Never includes the paid body.",
        inputSchema: { articleId: z.string(), version: z.number().int().min(1).optional() },
      },
      async (input) => json(await getPreviewTool(deps, input)),
    );
    this.server.registerTool(
      "ask_scope",
      {
        description:
          "Answer a question about what an article version covers (target operation, SDK and version, environment, exclusions), using its public excerpt or legacy verification conditions. Says 'unverified' for anything the conditions do not cover. Never reveals the paid body.",
        inputSchema: {
          articleId: z.string(),
          version: z.number().int().min(1),
          question: z.string().min(1).max(500),
        },
      },
      async ({ articleId, version, question }) => {
        const result = await getPreviewTool(deps, { articleId, version });
        return json(
          result.found
            ? answerScope(result.preview, question)
            : {
                answer: "未検証です。その版は販売されていません。",
                status: "unverified",
                sourceFields: [],
              },
        );
      },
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

const allowedOrigins = (env: Env): string[] =>
  (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname !== "/mcp") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    const origins = allowedOrigins(env);
    const origin = request.headers.get("origin");
    if (request.method === "OPTIONS") {
      const headers = preflightHeaders(origin, origins);
      return headers === null
        ? Response.json({ error: "origin_not_allowed" }, { status: 403 })
        : new Response(null, { status: 204, headers });
    }
    guard ??= createGuard({
      allowedOrigins: origins,
      maxBytes: MAX_REQUEST_BYTES,
      limit: REQUESTS_PER_MINUTE,
      windowMs: 60_000,
      now: () => Date.now(),
    });
    const checked = await guard.check(request);
    const response = checked.ok ? await mcp.fetch(checked.request, env, ctx) : checked.response;
    const extra = corsHeaders(origin, origins);
    if (Object.keys(extra).length === 0) return response;
    const withCors = new Response(response.body, response);
    for (const [name, value] of Object.entries(extra)) withCors.headers.set(name, value);
    return withCors;
  },
};
