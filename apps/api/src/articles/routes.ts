import type { ArticlePreview } from "@fetchdog/shared";
import { ExcerptSchema, VerificationConditionsSchema, validateManuscript } from "@fetchdog/shared";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AuthorVerifier } from "../auth/author";
import { authenticate } from "../auth/session";
import type { AppConfig } from "../config";
import { createQuote } from "../payments/quote";
import type { PaymentServers } from "../payments/server";
import { type PayOutcome, payForOrder } from "../payments/settle";
import {
  getSeller,
  getVersion,
  listArticleVersions,
  listSellable,
  type SellableRow,
} from "../storage/d1";
import { confirmHcsRecord } from "./hcsConfirm";
import { createArticle, createRevision, unlistArticle, type WriteOutcome } from "./write";

// Free search and the paid content route (x402). Search never touches the facilitator, so it keeps
// working while payments are unavailable (FR-020).

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

const MAX_QUERY_LENGTH = 200;

export interface ArticleRouteDeps {
  servers: PaymentServers;
  /** Replaces the Privy check (tests). By default the Privy settings of the Worker are used. */
  verifyAuthor?: AuthorVerifier | undefined;
  now?: () => Date;
}

const HcsRefBody = z.object({
  topicId: z.string().regex(/^\d+\.\d+\.\d+$/),
  sequence: z.number().int().min(1),
});

function toPreview({ version, sellerEnsName }: SellableRow): ArticlePreview | null {
  let json: unknown;
  try {
    json = JSON.parse(version.previewJson);
  } catch {
    return null;
  }
  const legacy = VerificationConditionsSchema.safeParse(json);
  const excerpt = ExcerptSchema.safeParse(json);
  const metadata = legacy.success
    ? { conditions: legacy.data }
    : excerpt.success
      ? { publicPreview: excerpt.data }
      : null;
  if (!metadata || version.hcsTopicId === null || version.hcsSequence === null) return null;
  return {
    id: version.articleId,
    version: version.version,
    title: version.title,
    sellerEnsName,
    ...metadata,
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

function publicList(rows: SellableRow[], format: string | undefined) {
  return rows.flatMap((row) => {
    const preview = toPreview(row);
    return preview && ("conditions" in preview || format === "all") ? [preview] : [];
  });
}

export function articleRoutes({ servers, verifyAuthor, now = () => new Date() }: ArticleRouteDeps) {
  const routes = new Hono<Env>();
  const session = (c: Context<Env>) =>
    authenticate({
      authorization: c.req.header("Authorization"),
      operatorToken: (c.env as { OPERATOR_API_TOKEN?: string }).OPERATOR_API_TOKEN,
      privy: c.var.config.privy,
      verifyAuthor,
    });

  routes.get("/", async (c) => {
    const q = c.req.query("q")?.trim();
    if (q !== undefined && q.length > MAX_QUERY_LENGTH)
      return c.json({ error: "query_too_long" }, 400);
    const rows = await listSellable(c.env.DB, q || null, c.req.query("format") === "all");
    const previews = publicList(rows, c.req.query("format"));
    return c.json(previews);
  });

  routes.get("/:id/versions", async (c) => {
    const rows = await listArticleVersions(c.env.DB, c.req.param("id"));
    const previews = publicList(rows, c.req.query("format"));
    return previews.length === 0 ? c.json({ error: "not_found" }, 404) : c.json(previews);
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
      seller.articleStatus !== "published"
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
    const [sellable, owner] = await Promise.all([
      getVersion(c.env.DB, articleId, version),
      getSeller(c.env.DB, articleId),
    ]);
    if (
      sellable === null ||
      sellable.state !== "sellable" ||
      owner?.articleStatus !== "published"
    ) {
      return c.json({ error: "not_found" }, 404);
    }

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

  const writeResponse = (c: Context<Env>, outcome: WriteOutcome) => {
    switch (outcome.kind) {
      case "ok":
        return c.json(
          {
            id: outcome.id,
            version: outcome.version,
            bodySha256: outcome.bodySha256,
            // Where the author's wallet writes the record; null until the topic is configured.
            hcsTopicId: c.var.config.hcsTopicId,
          },
          201,
        );
      case "author_not_registered":
        return c.json({ error: "author_not_registered" }, 403);
      case "not_found":
        return c.json({ error: "not_found" }, 404);
      case "forbidden":
        return c.json({ error: "forbidden" }, 403);
      case "too_large":
        return c.json({ error: "body_too_large" }, 413);
      case "conflict":
        return c.json({ error: "version_conflict" }, 409);
    }
  };

  // Posting a new article: its first version is stored, and becomes sellable only after its HCS
  // record is confirmed. An operator token cannot post (it is not an author).
  routes.post("/", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const check = validateManuscript(await c.req.json().catch(() => null));
    if (!check.ok) return c.json({ missing: check.missing }, 422);
    const outcome = await createArticle(
      { db: c.env.DB, bodies: c.env.BODIES },
      { authorId: who.authorId, manuscript: check.manuscript },
    );
    if (outcome.kind === "author_not_registered") {
      return c.json({ error: "author_not_registered", authorId: who.authorId }, 403);
    }
    return writeResponse(c, outcome);
  });

  // A revision is a new version; earlier versions are untouched.
  routes.put("/:id", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const check = validateManuscript(await c.req.json().catch(() => null));
    if (!check.ok) return c.json({ missing: check.missing }, 422);
    return writeResponse(
      c,
      await createRevision(
        { db: c.env.DB, bodies: c.env.BODIES },
        { authorId: who.authorId, articleId: c.req.param("id"), manuscript: check.manuscript },
      ),
    );
  });

  // Unlisting hides the article from search and new sales. Versions that buyers own stay.
  routes.delete("/:id", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const outcome = await unlistArticle(
      { db: c.env.DB, bodies: c.env.BODIES },
      { authorId: who.authorId, articleId: c.req.param("id") },
    );
    if (outcome === "not_found") return c.json({ error: "not_found" }, 404);
    if (outcome === "forbidden") return c.json({ error: "forbidden" }, 403);
    return c.body(null, 204);
  });

  // The author's CLI wrote the version record to HCS; the API checks it on the Mirror Node before
  // the version can be sold. Needs an author; the version must belong to them.
  routes.get("/:id/versions/:version/publication", async (c) => {
    const who = await session(c);
    if (!who?.operator) return c.json({ error: "operator_required" }, 403);
    const version = Number(c.req.param("version"));
    if (!Number.isSafeInteger(version) || version < 1)
      return c.json({ error: "invalid_version" }, 400);
    const row = await getVersion(c.env.DB, c.req.param("id"), version);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ id: row.articleId, version, bodySha256: row.bodySha256, state: row.state });
  });

  routes.post("/:id/versions/:version/hcs", async (c) => {
    // The operator (a Wrangler secret) may confirm records for any article. The record itself is
    // still checked in full.
    const author = await session(c);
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
      {
        authorId: author.authorId,
        operator: author.operator,
        articleId: c.req.param("id"),
        version,
        ...body.data,
      },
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
