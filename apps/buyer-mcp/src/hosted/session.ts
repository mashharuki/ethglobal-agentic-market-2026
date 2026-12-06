import { budgetConsent, sha256Hex } from "@fetchdog/shared";
import { type Hex, verifyMessage } from "viem";
import { z } from "zod";

import { checkDelegation, prepareDelegation } from "./delegation.ts";

export interface Env {
  PRIVY_APP_ID?: string;
  PRIVY_APP_SECRET?: string;
  PRIVY_AUTHORIZATION_KEY?: string;
  PRIVY_SIGNER_ID?: string;
  DB: D1Database;
  API: { fetch: typeof fetch };
  SELLER: { fetch: typeof fetch };
  WEB_ORIGIN: string;
  API_URL: string;
}
export interface Grant {
  wallet_id: string | null;
  id: string;
  address: string;
  ens: string | null;
  budget: number;
  allow_association: number;
  expires: number;
}
const approval = z.object({
  walletId: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/)
    .optional(),
  address: z.string().regex(/^0x[\da-fA-F]{40}$/),
  amount: z.number().int().min(0).max(1_000_000),
  association: z.boolean(),
  expires: z.number().int(),
  signature: z.string().regex(/^0x[\da-fA-F]{130}$/),
});
export async function active(db: D1Database, id: string) {
  return db
    .prepare(
      "SELECT id,address,ens,budget,allow_association,expires,wallet_id FROM buyer_sessions WHERE id=? AND revoked=0 AND expires>? AND (wallet_id IS NULL OR activated=1)",
    )
    .bind(id, Date.now())
    .first<Grant>();
}
export function bearer(request: Request) {
  return /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("Authorization") ?? "")?.[1];
}
export async function browserRoute(env: Env, request: Request, path: string) {
  const secret = bearer(request);
  if (!secret) return Response.json({ error: "unauthorized" }, { status: 401 });
  const id = await sha256Hex(await sha256Hex(secret));
  if (path === "/approve") {
    const parsed = approval.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_approval" }, { status: 400 });
    const { address, amount, association, expires, signature, walletId } = parsed.data;
    if (expires <= Date.now() || expires > Date.now() + (walletId ? 15 : 16) * 60000)
      return Response.json({ error: "invalid_expiry" }, { status: 400 });
    const token = request.headers.get("X-Privy-Token");
    if (!token) return Response.json({ error: "login_required" }, { status: 401 });
    const me = await env.API.fetch(`${env.API_URL}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "manual",
    }).catch(() => null);
    if (me?.status === 401 || me?.status === 403)
      return Response.json({ error: "login_required" }, { status: 401 });
    if (!me?.ok) return Response.json({ error: "login_unavailable" }, { status: 503 });
    const profile = (await me.json()) as {
      authorId: string;
      sellerEnsName?: string;
      payToAccountId?: string;
    };
    const valid = await verifyMessage({
      address: address as Hex,
      message: budgetConsent(id, address, amount, association, expires, walletId),
      signature: signature as Hex,
    });
    if (!valid) return Response.json({ error: "wrong_wallet" }, { status: 403 });
    // A new approval replaces the user's previous session. Replaying this same signed grant must never reset its spending.
    const exists = await env.DB.prepare("SELECT 1 FROM buyer_sessions WHERE id=?").bind(id).first();
    if (exists) return Response.json({ error: "already_open" }, { status: 409 });
    const delegation = walletId
      ? await prepareDelegation(env, walletId, address, expires, id, profile.authorId)
      : undefined;
    const acct = profile.payToAccountId
      ? await fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${address}`).then(
          async (r) => (r.ok ? ((await r.json()) as { account: string }).account : null),
        )
      : null;
    await env.DB.batch([
      env.DB.prepare("UPDATE buyer_sessions SET revoked=1 WHERE owner=? AND id<>?").bind(
        profile.authorId,
        id,
      ),
      env.DB.prepare(
        "INSERT INTO buyer_sessions(id,owner,address,ens,budget,allow_association,expires,wallet_id,policy_id) VALUES(?,?,?,?,?,?,?,?,?)",
      ).bind(
        id,
        profile.authorId,
        address,
        acct && acct === profile.payToAccountId ? (profile.sellerEnsName ?? null) : null,
        amount,
        Number(association),
        expires,
        walletId ?? null,
        delegation?.policyId ?? null,
      ),
    ]);
    return Response.json({ ok: true, delegation });
  }
  if (path === "/activate") {
    const pending = await env.DB.prepare(
      "SELECT wallet_id,policy_id FROM buyer_sessions WHERE id=? AND expires>? AND revoked=0",
    )
      .bind(id, Date.now())
      .first<{ wallet_id: string | null; policy_id: string | null }>();
    if (
      !pending?.wallet_id ||
      !pending.policy_id ||
      !(await checkDelegation(env, pending.wallet_id, pending.policy_id))
    )
      return Response.json({ error: "delegation_missing" }, { status: 403 });
    const activated = await env.DB.prepare(
      "UPDATE buyer_sessions SET activated=1 WHERE id=? AND expires>? AND revoked=0",
    )
      .bind(id, Date.now())
      .run();
    return Response.json(
      { ok: activated.meta.changes === 1 },
      { status: activated.meta.changes === 1 ? 200 : 409 },
    );
  }
  if (path === "/stop") {
    await env.DB.prepare("UPDATE buyer_sessions SET revoked=1 WHERE id=?").bind(id).run();
    return Response.json({ ok: true });
  }
  const session = await active(env.DB, id);
  if (!session) return Response.json({ error: "session_expired" }, { status: 401 });
  if (path === "/valid") return Response.json({ active: true });
  if (session.wallet_id) return Response.json({ error: "worker_signer" }, { status: 409 });
  if (path === "/claim") {
    const job = await env.DB.prepare(
      "UPDATE buyer_jobs SET state='working' WHERE id=(SELECT id FROM buyer_jobs WHERE session=? AND state='queued' ORDER BY rowid LIMIT 1) AND state='queued' RETURNING id,article,version,price",
    )
      .bind(id)
      .first();
    return Response.json({ job });
  }
  if (path === "/finish") {
    const body = z
      .object({ id: z.uuid(), result: z.string().max(500000), unsigned: z.boolean() })
      .parse(await request.json());
    // Release only an unsigned reservation, never a payment with uncertain settlement.
    await env.DB.prepare(
      "UPDATE buyer_jobs SET result=?,state=? WHERE session=? AND id=? AND state='working'",
    )
      .bind(body.result, body.unsigned ? "unsigned" : "done", id, body.id)
      .run();
    return Response.json({ ok: true });
  }
  return Response.json({ error: "not_found" }, { status: 404 });
}

export async function reserve(
  db: D1Database,
  g: Grant,
  article: string,
  version: number,
  price: number,
) {
  const association = version === 0;
  const jobId = crypto.randomUUID();
  await db
    .prepare(`INSERT OR IGNORE INTO buyer_jobs(id,session,article,version,price)
 SELECT ?,id,?,?,? FROM buyer_sessions WHERE id=? AND revoked=0 AND expires>?
 AND (wallet_id IS NULL OR activated=1) AND (?=0 OR allow_association=1) AND
 budget>=?+COALESCE((SELECT SUM(price) FROM buyer_jobs WHERE session=? AND state!='unsigned'),0)
 ON CONFLICT(session,article,version) DO UPDATE SET id=excluded.id, state='queued',result=NULL,price=excluded.price WHERE buyer_jobs.state='unsigned'`)
    .bind(jobId, article, version, price, g.id, Date.now(), Number(association), price, g.id)
    .run();
  const job = await db
    .prepare("SELECT id,state,result FROM buyer_jobs WHERE session=? AND article=? AND version=?")
    .bind(g.id, article, version)
    .first();
  return (
    job ?? {
      stopped: true,
      reason: association ? "association_not_authorized" : "budget_or_session_limit",
    }
  );
}
