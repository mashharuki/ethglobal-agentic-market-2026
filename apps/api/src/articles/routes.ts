import type { Preview } from "@fetchdog/shared";
import { VerificationConditionsSchema } from "@fetchdog/shared";
import { Hono } from "hono";
import type { AppConfig } from "../config";
import { createQuote } from "../payments/quote";
import type { PaymentServers } from "../payments/server";
import { type PayOutcome, payForOrder } from "../payments/settle";
import { listSellable } from "../storage/d1";

// Free search and the paid content route (x402). Search never touches the facilitator, so it keeps
// working while payments are unavailable (FR-020).

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

const MAX_QUERY_LENGTH = 200;

export function articleRoutes(servers: PaymentServers, now: () => Date = () => new Date()) {
  const routes = new Hono<Env>();

  routes.get("/", async (c) => {
    const q = c.req.query("q")?.trim();
    if (q !== undefined && q.length > MAX_QUERY_LENGTH)
      return c.json({ error: "query_too_long" }, 400);
    const rows = await listSellable(c.env.DB, q === undefined || q === "" ? null : q);
    const previews: Preview[] = rows.flatMap(({ version, sellerEnsName }) => {
      const conditions = VerificationConditionsSchema.safeParse(JSON.parse(version.previewJson));
      if (!conditions.success || version.hcsTopicId === null || version.hcsSequence === null) {
        return [];
      }
      return [
        {
          id: version.articleId,
          version: version.version,
          title: version.title,
          sellerEnsName,
          conditions: conditions.data,
          priceAtomic: version.priceAtomic,
          bodySha256: version.bodySha256,
          hcs: {
            topicId: version.hcsTopicId,
            sequence: version.hcsSequence,
            ...(version.hcsConsensusTimestamp !== null && {
              consensusTimestamp: version.hcsConsensusTimestamp,
            }),
          },
        },
      ];
    });
    return c.json(previews);
  });

  routes.get("/:id/versions/:version/content", async (c) => {
    const payment = c.var.config.payment;
    if (payment === null) return c.json({ error: "payments_not_configured" }, 503);
    const articleId = c.req.param("id");
    const version = Number(c.req.param("version"));
    if (!Number.isInteger(version) || version < 1) return c.json({ error: "invalid_version" }, 400);

    let server: Awaited<ReturnType<PaymentServers>>;
    try {
      server = await servers(payment);
    } catch {
      return c.json({ error: "facilitator_unavailable" }, 503);
    }
    const ctx = { db: c.env.DB, config: payment, server, now };
    const resourceUrl = new URL(c.req.url).origin + new URL(c.req.url).pathname;

    const signature = c.req.header("PAYMENT-SIGNATURE");
    if (signature === undefined) {
      const buyer = c.req.header("X-Buyer-Account");
      if (buyer === undefined) return c.json({ error: "buyer_account_required" }, 400);
      const quote = await createQuote(ctx, { articleId, version, buyer, resourceUrl });
      switch (quote.kind) {
        case "invalid_buyer":
          return c.json({ error: "invalid_buyer_account" }, 400);
        case "not_found":
          return c.json({ error: "not_found" }, 404);
        case "conflict":
          return c.json({ error: quote.error }, 409);
        case "quote": {
          const { order } = quote;
          c.header("PAYMENT-REQUIRED", quote.header);
          return c.json(
            {
              orderId: order.id,
              articleId: order.articleId,
              version: order.version,
              bodySha256: order.bodySha256,
              priceAtomic: order.priceAtomic,
              asset: order.asset,
              network: order.network,
              payTo: order.payTo,
            },
            402,
          );
        }
      }
    }

    const orderId = c.req.header("X-Order-Id");
    if (orderId === undefined) return c.json({ error: "order_id_required" }, 400);
    const outcome: PayOutcome = await payForOrder(ctx, {
      articleId,
      version,
      orderId,
      signature,
      resourceUrl,
      bodies: c.env.BODIES,
    });
    switch (outcome.kind) {
      case "paid":
        c.header("PAYMENT-RESPONSE", outcome.responseHeader);
        return c.json(outcome.purchase, 200);
      case "payment_required":
        c.header("PAYMENT-REQUIRED", outcome.header);
        return c.json(outcome.body, 402);
      case "conflict":
        return c.json({ error: outcome.error }, 409);
      case "bad_request":
        return c.json({ error: outcome.error }, 400);
      case "not_found":
        return c.json({ error: "not_found" }, 404);
      case "unavailable":
        return c.json({ error: outcome.error }, 503);
      case "server_error":
        return c.json({ error: "internal_error", requestId: c.var.requestId }, 500);
    }
  });

  return routes;
}
