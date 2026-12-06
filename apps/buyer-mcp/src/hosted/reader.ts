import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { sha256Hex } from "@fetchdog/shared";
import { z } from "zod";
import { privyClient } from "./delegation.ts";
import type { Env } from "./session.ts";

export interface ReaderEnv extends Env {
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
}

function localCallback(uri: string) {
  const u = new URL(uri);
  return (
    u.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
    !!u.port &&
    !u.username &&
    !u.password &&
    !u.hash
  );
}

export async function beginReader(request: Request, env: ReaderEnv) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  const auth = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  if (
    auth.responseType !== "code" ||
    auth.codeChallengeMethod !== "S256" ||
    !auth.codeChallenge ||
    !localCallback(auth.redirectUri)
  )
    return new Response("Start authentication from Claude Code.", { status: 400 });
  const challenge = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO reader_authorizations(challenge,auth_request,expires) VALUES(?,?,?)",
  )
    .bind(await sha256Hex(challenge), JSON.stringify(auth), Date.now() + 600000)
    .run();
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${env.WEB_ORIGIN}/?buyer#reader=${challenge}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const readerApproval = z
  .object({
    challenge: z.uuid(),
    amount: z.number().int().min(0).max(1000000),
    association: z.boolean(),
  })
  .strict();

async function readerWallet(env: Env, key: string) {
  const wallets = privyClient(env).wallets();
  const lookup = () => wallets.get(`ext_wal_${key}`);
  let wallet: Awaited<ReturnType<typeof lookup>>;
  try {
    wallet = await lookup();
  } catch (e) {
    if (!(e && typeof e === "object" && "status" in e && e.status === 404)) throw e;
    try {
      wallet = await wallets.create({
        chain_type: "ethereum",
        owner_id: env.PRIVY_SIGNER_ID,
        external_id: key,
        idempotency_key: key,
      });
    } catch (createError) {
      // Concurrent first logins and a lost create response both resolve to the same external ID.
      wallet = await lookup().catch(() => {
        throw createError;
      });
    }
  }
  if (
    wallet.external_id !== key ||
    wallet.owner_id !== env.PRIVY_SIGNER_ID ||
    wallet.chain_type !== "ethereum" ||
    !/^0x[0-9a-f]{40}$/i.test(wallet.address)
  )
    throw Error("Unexpected reader wallet");
  return wallet;
}

export async function approveReader(req: Request, env: ReaderEnv) {
  const headers = {
    "Access-Control-Allow-Origin": env.WEB_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
  if (req.headers.get("Origin") !== env.WEB_ORIGIN) return fail("forbidden", 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return fail("method", 405);
  const token = /^Bearer ([^\s]+)$/.exec(req.headers.get("Authorization") ?? "")?.[1];
  if (!token) return fail("login_required", 401);
  const input = readerApproval.safeParse(await req.json().catch(() => null));
  if (!input.success) return fail("invalid_approval", 400);
  const { challenge, amount, association } = input.data;
  try {
    const identity = await privyClient(env)
      .utils()
      .auth()
      .verifyAccessToken(token)
      .catch(() => null);
    if (!identity) return fail("login_required", 401);
    const key = await sha256Hex(`fetchdog:reader:v1:${identity.user_id}`);
    const row = await env.DB.prepare(
      "DELETE FROM reader_authorizations WHERE challenge=? AND expires>? RETURNING auth_request",
    )
      .bind(await sha256Hex(challenge), Date.now())
      .first<{ auth_request: string }>();
    if (!row) return fail("restart", 410);
    const wallet = await readerWallet(env, key);
    const auth: AuthRequest = JSON.parse(row.auth_request);
    const id = crypto.randomUUID();
    const result = await env.OAUTH_PROVIDER.completeAuthorization({
      request: auth,
      userId: key,
      scope: auth.scope,
      metadata: {},
      props: { session: id },
    });
    const owner = `reader:${key}`;
    await env.DB.batch([
      env.DB.prepare("UPDATE buyer_sessions SET revoked=1 WHERE owner=? AND revoked=0").bind(owner),
      env.DB.prepare(
        "INSERT INTO buyer_sessions(id,owner,address,budget,allow_association,expires,wallet_id,activated) VALUES(?,?,?,?,?,?,?,1)",
      ).bind(
        id,
        owner,
        wallet.address,
        amount,
        Number(association),
        Date.now() + 900000,
        wallet.id,
      ),
    ]);
    return Response.json({ redirectTo: result.redirectTo }, { headers });
  } catch {
    return fail("reader_unavailable", 503);
  }
}
