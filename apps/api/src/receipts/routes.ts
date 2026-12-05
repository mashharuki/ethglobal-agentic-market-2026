import { Hono } from "hono";
import type { AppConfig } from "../config";
import { createChallenge } from "./challenge";
import { redeemPurchase } from "./redeem";

type Env = { Bindings: CloudflareBindings; Variables: { config: AppConfig; requestId: string } };

const STATUS = {
  challenge_invalid: 401,
  challenge_expired: 401,
  challenge_reused: 409,
  no_purchase_record: 404,
  not_purchased: 402,
  different_key: 403,
  bad_signature: 403,
  server_error: 500,
} as const;

export function receiptRoutes(now: () => Date = () => new Date()) {
  const routes = new Hono<Env>();

  routes.post("/challenge", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const outcome = await createChallenge(
      { db: c.env.DB, origin: new URL(c.req.url).origin, now },
      { articleId: body?.articleId, version: body?.version, transactionId: body?.transactionId },
    );
    if (outcome.kind === "bad_request") return c.json({ error: "invalid_request" }, 400);
    if (outcome.kind === "not_found") return c.json({ error: "not_found" }, 404);
    return c.json(
      { nonce: outcome.nonce, message: outcome.message, expiresAt: outcome.expiresAt },
      201,
    );
  });

  routes.post("/", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const { nonce, transactionId, publicKey, signature } = body ?? {};
    if ([nonce, transactionId, publicKey, signature].some((v) => typeof v !== "string")) {
      return c.json({ error: "invalid_request" }, 400);
    }
    const payment = c.var.config.payment;
    const outcome = await redeemPurchase(
      {
        db: c.env.DB,
        bodies: c.env.BODIES,
        mirror: payment === null ? null : { url: payment.mirrorUrl, asset: payment.asset },
        now,
      },
      {
        nonce: nonce as string,
        transactionId: transactionId as string,
        publicKey: publicKey as string,
        signature: signature as string,
      },
    );
    if (outcome.kind === "ok") return c.json(outcome.purchase, 200);
    const status = STATUS[outcome.kind];
    return c.json(
      {
        error: outcome.kind === "server_error" ? "internal_error" : outcome.kind,
        ...(outcome.kind === "server_error" && { requestId: c.var.requestId }),
      },
      status,
    );
  });

  return routes;
}
