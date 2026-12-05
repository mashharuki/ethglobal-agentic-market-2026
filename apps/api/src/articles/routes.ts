import type { Preview } from "@fetchdog/shared";
import { VerificationConditionsSchema } from "@fetchdog/shared";
import { Hono } from "hono";
import { z } from "zod";
import { type AuthorVerifier, bearerToken, isOperatorToken } from "../auth/author";
import type { AppConfig } from "../config";
import { createQuote } from "../payments/quote";
import type { PaymentServers } from "../payments/server";
import { type PayOutcome, payForOrder } from "../payments/settle";
import { getSeller, getVersion, listSellable, type SellableRow } from "../storage/d1";
import { confirmHcsRecord } from "./hcsConfirm";

// Free search and the paid content route (x402). Search never touches the facilitator, so it keeps
// working while payments are unavailable (FR-020).

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

const MAX_QUERY_LENGTH = 200;

export interface ArticleRouteDeps {
  servers: PaymentServers;
  verifyAuthor: AuthorVerifier;
  now?: () => Date;
}

const HcsRefBody = z.object({
  topicId: z.string().regex(/^\d+\.\d+\.\d+$/),
  sequence: z.number().int().min(1),
});

function toPreview({ version, sellerEnsName }: SellableRow): Preview | null {
  let json: unknown;
  try {
    json = JSON.parse(version.previewJson);
  } catch {
    return null;
  }
  const conditions = VerificationConditionsSchema.safeParse(json);
  if (!conditions.success || version.hcsTopicId === null || version.hcsSequence === null) {
    return null;
  }
  return {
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
  };
}

export function articleRoutes({ servers, verifyAuthor, now = () => new Date() }: ArticleRouteDeps) {
  const routes = new Hono<Env>();

  routes.get("/", async (c) => {
    const q = c.req.query("q")?.trim();
    if (q !== undefined && q.length > MAX_QUERY_LENGTH)
      return c.json({ error: "query_too_long" }, 400);
    const rows = await listSellable(c.env.DB, q === undefined || q === "" ? null : q);
    const previews = rows.flatMap((row) => toPreview(row) ?? []);
    return c.json(previews);
  });

  routes.get("/:id/versions/:version", async (c) => {
    const version = Number(c.req.param("version"));
    if (!Number.isInteger(version) || version < 1) return c.json({ error: "invalid_version" }, 400);
    const [row, seller] = await Promise.all([
      getVersion(c.env.DB, c.req.param("id"), version),
      getSeller(c.env.DB, c.req.param("id")),
    ]);
    if (
      row === null ||
      seller === null ||
      row.state !== "sellable" ||
      seller.articleStatus === "draft"
    ) {
      return c.json({ error: "not_found" }, 404);
    }
    const preview = toPreview({ version: row, sellerEnsName: seller.sellerEnsName });
    return preview === null ? c.json({ error: "not_found" }, 404) : c.json(preview);
  });

  routes.get("/:id/versions/:version/content", async (c) => {
    const payment = c.var.config.payment;
    if (payment === null) return c.json({ error: "payments_not_configured" }, 503);
    const articleId = c.req.param("id");
    const version = Number(c.req.param("version"));
    if (!Number.isInteger(version) || version < 1) return c.json({ error: "invalid_version" }, 400);

    // A version that cannot be sold is a 404 whether or not the facilitator is reachable.
    const sellable = await getVersion(c.env.DB, articleId, version);
    if (sellable === null || sellable.state !== "sellable")
      return c.json({ error: "not_found" }, 404);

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

  // The author's CLI wrote the version record to HCS; the API checks it on the Mirror Node before
  // the version can be sold. Needs an author; the version must belong to them.
  routes.post("/:id/versions/:version/hcs", async (c) => {
    const token = bearerToken(c.req.header("Authorization"));
    // The operator (a Wrangler secret) may confirm records for any article until author login
    // (Privy, T054) is in place. The record itself is still checked in full.
    const operator =
      token !== null &&
      isOperatorToken(token, (c.env as { OPERATOR_API_TOKEN?: string }).OPERATOR_API_TOKEN);
    const author = operator
      ? { authorId: "operator" }
      : token === null
        ? null
        : await verifyAuthor(token);
    if (author === null) return c.json({ error: "unauthorized" }, 401);
    const { payment, hcsTopicId } = c.var.config;
    if (payment === null || hcsTopicId === null) {
      return c.json({ error: "hcs_not_configured" }, 503);
    }
    const version = Number(c.req.param("version"));
    const body = HcsRefBody.safeParse(await c.req.json().catch(() => null));
    if (!Number.isInteger(version) || version < 1 || !body.success) {
      return c.json({ error: "invalid_request" }, 400);
    }
    const outcome = await confirmHcsRecord(
      { db: c.env.DB, bodies: c.env.BODIES, mirrorUrl: payment.mirrorUrl, topicId: hcsTopicId },
      { authorId: author.authorId, operator, articleId: c.req.param("id"), version, ...body.data },
    );
    switch (outcome.kind) {
      case "sellable":
        return c.json({ state: "sellable" }, 200);
      case "not_found":
        return c.json({ error: "not_found" }, 404);
      case "forbidden":
        return c.json({ error: "forbidden" }, 403);
      case "mismatch":
        return c.json({ error: "hcs_mismatch", reason: outcome.reason }, 409);
      case "unavailable":
        return c.json({ error: outcome.reason }, 503);
    }
  });

  return routes;
}
