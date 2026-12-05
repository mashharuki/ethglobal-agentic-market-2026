import { type Context, Hono } from "hono";
import type { AuthorVerifier } from "../auth/author";
import { authenticate } from "../auth/session";
import type { AppConfig } from "../config";
import { getAuthor, listOwnVersions } from "../storage/d1";
import { checkAuthorAssociation } from "./check";

// The logged-in author's own view: who they are, their articles with the state of each version, and
// whether their payee account can receive the payment asset.

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

export function authorRoutes({ verifyAuthor }: { verifyAuthor?: AuthorVerifier | undefined }) {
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

  routes.get("/articles", async (c) => {
    const who = await session(c);
    if (who === null) return c.json({ error: "unauthorized" }, 401);
    return c.json(await listOwnVersions(c.env.DB, who.authorId));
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
