import { Hono } from "hono";
import { cors } from "hono/cors";
import { articleRoutes } from "./articles/routes";
import type { AuthorVerifier } from "./auth/author";
import { createFeeSponsor, type FeeSponsor, resumeFeeGrants } from "./authors/fee-sponsor";
import { configuredIssuer, type Issuer } from "./authors/issuer";
import { advanceRegistration } from "./authors/registration";
import { authorRoutes } from "./authors/routes";
import { type AppConfig, ConfigError, loadConfig } from "./config";
import { describeError } from "./errors";
import { createPaymentServers } from "./payments/server";
import { receiptRoutes } from "./receipts/routes";
import { transactionRoutes } from "./transactions/list";

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

// x402 v2 HTTP headers: the 402 challenge, the signed payment, and the settlement receipt.
const X402_REQUEST_HEADERS = ["PAYMENT-SIGNATURE"];
const X402_RESPONSE_HEADERS = ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"];

export interface AppOptions {
  verifyAuthor?: AuthorVerifier;
  issuer?: Issuer;
  feeSponsor?: FeeSponsor;
}

export function createApp({ verifyAuthor, issuer, feeSponsor }: AppOptions = {}): Hono<Env> {
  const app = new Hono<Env>();

  app.use("*", async (c, next) => {
    c.set("requestId", crypto.randomUUID());
    try {
      c.set("config", loadConfig(c.env as unknown as Record<string, unknown>));
    } catch (error) {
      if (error instanceof ConfigError) {
        return c.json({ error: "misconfigured", invalid: error.invalid }, 500);
      }
      throw error;
    }
    await next();
  });

  app.use("*", (c, next) =>
    cors({
      origin: (origin) => (c.var.config.allowedOrigins.includes(origin) ? origin : null),
      allowHeaders: [
        "Authorization",
        "Content-Type",
        "X-Buyer-Account",
        "X-Order-Id",
        ...X402_REQUEST_HEADERS,
      ],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      exposeHeaders: X402_RESPONSE_HEADERS,
      maxAge: 600,
    })(c, next),
  );

  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/api/redeem", receiptRoutes());
  app.route("/api/me", authorRoutes({ verifyAuthor, issuer, feeSponsor }));
  app.route("/api/transactions", transactionRoutes());
  app.route("/api/articles", articleRoutes({ servers: createPaymentServers(), verifyAuthor }));

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  app.onError((error, c) => {
    console.error(JSON.stringify(describeError(error, c.req.raw, c.var.requestId ?? "unknown")));
    return c.json({ error: "internal_error", requestId: c.var.requestId }, 500);
  });
  return app;
}

const app = createApp();
export default Object.assign(app, {
  async scheduled(_event: ScheduledController, env: CloudflareBindings) {
    const sponsor = createFeeSponsor(env);
    if (sponsor)
      await resumeFeeGrants(env.DB, sponsor).catch(() =>
        console.warn("Author fee grant will retry"),
      );
    const service = configuredIssuer(env);
    if (!service) return;
    const { results } = await env.DB.prepare(
      "SELECT author_id FROM author_registrations WHERE paused=0 ORDER BY last_attempt LIMIT 5",
    ).all<{ author_id: string }>();
    for (const row of results) {
      await env.DB.prepare(
        "UPDATE author_registrations SET last_attempt=unixepoch() WHERE author_id=?",
      )
        .bind(row.author_id)
        .run();
      try {
        await advanceRegistration(env.DB, service, row.author_id);
      } catch {
        console.warn("Author registration will retry");
      }
    }
  },
});
