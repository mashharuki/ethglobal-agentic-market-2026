import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { hostedBuyerUrl } from "@fetchdog/shared";
import { createGuard } from "../../../seller-mcp/src/guard.ts";
import { approveReader, beginReader, type ReaderEnv } from "./reader.ts";
import { active } from "./session.ts";
import worker from "./worker.ts";

const resource = `${hostedBuyerUrl}/reader/mcp`;
let authGuard: ReturnType<typeof createGuard> | undefined;
const provider = new OAuthProvider<ReaderEnv>({
  apiRoute: "/reader/mcp",
  resourceMetadata: { resource },
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/oauth/token",
  clientRegistrationEndpoint: "/oauth/register",
  accessTokenTTL: 900,
  refreshTokenTTL: 0,
  clientIdMetadataDocumentEnabled: false,
  apiHandler: {
    async fetch(req, env, ctx) {
      const { session } = ctx.props as { session?: string };
      if (!session || !(await active(env.DB, session)))
        return new Response(null, {
          status: 401,
          headers: {
            "WWW-Authenticate": `Bearer resource_metadata="${hostedBuyerUrl}/.well-known/oauth-protected-resource/reader/mcp", error="invalid_token"`,
          },
        });
      return worker.fetch(req, env, ctx, session);
    },
  },
  defaultHandler: {
    async fetch(req, env, ctx) {
      const path = new URL(req.url).pathname;
      if (path === "/authorize") {
        try {
          return await beginReader(req, env);
        } catch {
          return new Response("Invalid authorization request.", { status: 400 });
        }
      }
      if (path === "/reader/approve") return approveReader(req, env);
      return worker.fetch(req, env, ctx);
    },
  },
});
export default {
  async fetch(req: Request, env: ReaderEnv, ctx: ExecutionContext) {
    const path = new URL(req.url).pathname;
    if (
      ["/authorize", "/oauth/register", "/reader/approve"].includes(path) &&
      req.method !== "OPTIONS"
    ) {
      authGuard ??= createGuard({
        allowedOrigins: [env.WEB_ORIGIN],
        limit: 60,
        maxBytes: 8192,
        windowMs: 60000,
        now: Date.now,
      });
      const checked = await authGuard.check(req);
      if (!checked.ok) return checked.response;
      req = checked.request;
    }
    return provider.fetch(req, env, ctx);
  },
  async scheduled(event: unknown, env: ReaderEnv) {
    await worker.scheduled(event, env);
    await env.DB.prepare("DELETE FROM reader_authorizations WHERE expires<=?")
      .bind(Date.now())
      .run();
  },
};
