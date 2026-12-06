import { authorLabel, ExcerptSchema } from "@fetchdog/shared";
import { type Context, Hono } from "hono";
import type { AuthorVerifier } from "../auth/author";
import { authenticate } from "../auth/session";
import type { AppConfig } from "../config";
import {
  getArticleOwner,
  getAuthor,
  getVersion,
  latestVersionNumber,
  listOwnVersions,
} from "../storage/d1";
import { getBody } from "../storage/r2";
import { checkAuthorAssociation } from "./check";
import { createFeeSponsor, type FeeSponsor, sponsorRegistration } from "./fee-sponsor";
import { configuredIssuer, type Issuer } from "./issuer";
import { advanceRegistration, holdName, registrationFor, startRegistration } from "./registration";

// The logged-in author's own view: who they are, their articles with the state of each version, and
// whether their payee account can receive the payment asset. The author can also read back their
// own latest manuscript, so that revising an article starts from what is already there.

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

export function authorRoutes({
  verifyAuthor,
  issuer,
  feeSponsor,
}: {
  verifyAuthor?: AuthorVerifier | undefined;
  issuer?: Issuer | undefined;
  feeSponsor?: FeeSponsor | undefined;
}) {
  const routes = new Hono<Env>();
  const session = (c: Context<Env>) =>
    authenticate({
      authorization: c.req.header("Authorization"),
      operatorToken: undefined, // the operator is not an author: no author view for it
      privy: c.var.config.privy,
      verifyAuthor,
    });

  routes.get("/", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const author = await getAuthor(c.env.DB, who.authorId);
    return c.json(
      author === null
        ? { authorId: who.authorId, registered: false }
        : {
            authorId: author.id,
            registered: true,
            sellerEnsName: author.sellerEnsName,
            payToAccountId: author.payToAccountId,
            usdcAssociated: author.usdcAssociated,
            usdcCheckedAt: author.usdcCheckedAt,
          },
    );
  });

  routes.on(["GET", "POST"], "/registration", async (c) => {
    const who = await session(c);
    if (!who) return c.json({ error: "unauthorized" }, 401);
    const registered = await getAuthor(c.env.DB, who.authorId);
    if (registered) return c.json({ stage: "ready", name: registered.sellerEnsName });
    const service = issuer ?? configuredIssuer(c.env);
    if (!service) return c.json({ error: "issuer_unavailable" }, 503);
    if (c.req.method === "GET") {
      const row = await registrationFor(c.env.DB, who.authorId);
      if (row) return c.json({ stage: row.stage, name: row.name });
      const label = c.req.query("label");
      if (label === undefined) return c.json({ stage: "new" });
      const parsed = authorLabel.safeParse(label);
      if (!parsed.success) return c.json({ error: "invalid_registration" }, 400);
      const name = parsed.data + ".fetchdog.eth";
      const taken = await c.env.DB.prepare(
        "SELECT 1 FROM authors WHERE seller_ens_name=? UNION ALL SELECT 1 FROM author_registrations WHERE name=? UNION ALL SELECT 1 FROM author_name_holds WHERE name=? AND author_id<>? AND expires_at>unixepoch() LIMIT 1",
      )
        .bind(name, name, name, who.authorId)
        .first();
      return c.json({ stage: "new", available: !taken && (await service.available(name)) });
    }
    const body = await c.req.json().catch(() => null);
    if (body?.action === "sponsor") {
      const sponsor = feeSponsor ?? createFeeSponsor(c.env);
      const result = await sponsorRegistration(c.env.DB, sponsor, who.authorId, body);
      return c.json(result.body, result.code);
    }
    if (body?.action === "reserve") {
      const result = await holdName(c.env.DB, service, who.authorId, body.label);
      return c.json(result.body, result.code);
    }
    const result =
      body?.action === "advance"
        ? await advanceRegistration(c.env.DB, service, who.authorId)
        : await startRegistration(c.env.DB, service, who.authorId, body);
    return c.json(result.body, result.code);
  });

  routes.get("/articles", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const rows = await listOwnVersions(c.env.DB, who.authorId);
    // The topic is the same for every row; it is repeated so each row has all the wallet needs.
    return c.json(rows.map((row) => ({ ...row, hcsTopicId: c.var.config.hcsTopicId })));
  });

  // The latest version of one of my articles as a manuscript (title, price, conditions, body), to fill
  // the revise form. Someone else's article answers 404, the same as one that does not exist.
  routes.get("/articles/:articleId", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const articleId = c.req.param("articleId");
    const owner = await getArticleOwner(c.env.DB, articleId);
    if (owner === null || owner.authorId !== who.authorId)
      return c.json({ error: "not_found" }, 404);
    const version = await getVersion(
      c.env.DB,
      articleId,
      await latestVersionNumber(c.env.DB, articleId),
    );
    if (version === null) return c.json({ error: "not_found" }, 404);
    let markdown: string | null;
    try {
      markdown = await getBody(c.env.BODIES, version.bodyR2Key, version.bodySha256);
    } catch {
      return c.json({ error: "body_unavailable" }, 500);
    }
    if (markdown === null) return c.json({ error: "body_unavailable" }, 500);
    return c.json({
      articleId,
      version: version.version,
      title: version.title,
      priceAtomic: version.priceAtomic,
      ...storedMetadata(version.previewJson),
      markdown,
    });
  });

  routes.post("/check", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    const payment = c.var.config.payment;
    if (payment === null) return c.json({ error: "payments_not_configured" }, 503);
    const result = await checkAuthorAssociation(
      { db: c.env.DB, mirrorUrl: payment.mirrorUrl, asset: payment.asset, now: () => new Date() },
      who.authorId,
    );
    if (result.kind === "not_registered") return c.json({ error: "author_not_registered" }, 403);
    if (result.kind === "unavailable") return c.json({ error: "mirror_node_unavailable" }, 503);
    const { kind: _kind, ...body } = result;
    return c.json(body);
  });

  return routes;
}

function storedMetadata(json: string) {
  const value: unknown = JSON.parse(json);
  const excerpt = ExcerptSchema.safeParse(value);
  return excerpt.success ? { publicPreview: excerpt.data } : { conditions: value };
}
