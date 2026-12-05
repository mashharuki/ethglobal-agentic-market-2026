import { keccak256, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { redeemMessage } from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2, tamperR2 } from "../unit/api/d1-fake";

// US4: a buyer who already paid gets the same version again without paying, by proving it with the
// transaction, a signature from the buyer's own key, and a one-time challenge (FR-019, R-08, SC-008).
// The key pair is the throwaway one from tests/unit/shared/ecdsa.test.ts; signatures are made the way
// the Hedera SDK makes them: ECDSA over keccak256(message), 64 bytes r||s.

const KEY = "2b8c5f3e1d4a6970b3c2e1f0a9d8c7b6a5948372615049382716059483726150" as const;
const PUBLIC_KEY = "02e77833368fe2e051d67b1f84db22400771cf6501d923f0303ce5e44c8ea1cc79";
const OTHER = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318" as const;
const TX = "0.0.7162784-1796434537-772146580";
const BUYER = "0.0.5005";
const BODY_1 = "# 版 1\n\n引用できる一行\n";
const ORIGIN = "https://api.test";

let db: D1Database;
let bucket: R2Bucket;
let mirror: { transactions: Record<string, unknown>; keys: Record<string, string | null> };
let facilitatorDown = true;
const app = createApp();

const env = () =>
  ({
    DB: db,
    BODIES: bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
  }) as unknown as CloudflareBindings;

const sign = async (message: string, key: `0x${string}` = `0x${KEY}`) => {
  const hex = await privateKeyToAccount(key).sign({ hash: keccak256(toBytes(message)) });
  return hex.slice(2, 130); // r || s, without the recovery id
};

const post = (path: string, body: unknown) =>
  app.request(
    `${ORIGIN}${path}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    env(),
  );

const challenge = async (over: Record<string, unknown> = {}) => {
  const response = await post("/api/redeem/challenge", {
    articleId: "a1",
    version: 1,
    transactionId: TX,
    ...over,
  });
  return {
    response,
    body: (await response.clone().json()) as { nonce: string; message: string; expiresAt: string },
  };
};

const redeem = async (
  c: { nonce: string; message: string },
  over: {
    transactionId?: string;
    publicKey?: string;
    signature?: string;
    key?: `0x${string}`;
    message?: string;
  } = {},
) =>
  post("/api/redeem", {
    nonce: c.nonce,
    transactionId: over.transactionId ?? TX,
    publicKey: over.publicKey ?? PUBLIC_KEY,
    signature: over.signature ?? (await sign(over.message ?? c.message, over.key)),
  });

const addVersion = async (version: number, body: string, price = "10000") => {
  const stored = await putBody(bucket, "a1", version, body);
  await insertVersion(db, {
    articleId: "a1",
    version,
    title: `v${version}`,
    previewJson: "{}",
    priceAtomic: price,
    bodySha256: stored.sha256,
    bodyR2Key: stored.key,
  });
  await markSellable(db, "a1", version, {
    topicId: "0.0.1",
    sequence: version,
    consensusTimestamp: "1.000000001",
  });
};

const entitle = (tx = TX, version = 1, article = "a1", buyer = BUYER) =>
  db
    .prepare("INSERT INTO entitlements VALUES (?1, ?2, ?3, ?4, ?5, '2026-12-05T01:00:00.000Z')")
    .bind(buyer, article, version, tx, PUBLIC_KEY)
    .run();

beforeEach(async () => {
  db = createFakeD1();
  bucket = createFakeR2();
  mirror = { transactions: {}, keys: {} };
  facilitatorDown = true;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.origin === "http://facilitator.stub")
      return facilitatorDown ? new Response("{}", { status: 503 }) : new Response("{}");
    const tx = /\/transactions\/([^/]+)$/.exec(url.pathname)?.[1];
    if (tx !== undefined) {
      const found = mirror.transactions[tx];
      return found === undefined
        ? new Response("{}", { status: 404 })
        : Response.json({ transactions: [found] });
    }
    const account = /\/accounts\/([\d.]+)$/.exec(url.pathname)?.[1];
    if (account !== undefined && account in mirror.keys) {
      const key = mirror.keys[account];
      return Response.json({
        account,
        key: key === null ? null : { _type: "ECDSA_SECP256K1", key },
      });
    }
    return new Response("{}", { status: 404 });
  });
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  await addVersion(1, BODY_1);
  await entitle();
});
afterEach(() => vi.unstubAllGlobals());

describe("challenge (R-08)", () => {
  it("issues a one-time challenge that names the version, the transaction, the origin and the expiry", async () => {
    const { response, body } = await challenge();
    expect(response.status).toBe(201);
    expect(body.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(body.message).toBe(
      redeemMessage({
        articleId: "a1",
        version: 1,
        transactionId: TX,
        origin: ORIGIN,
        nonce: body.nonce,
        expiresAt: body.expiresAt,
      }),
    );
  });

  it("issues different nonces, and none for a version that does not exist", async () => {
    const [a, b] = await Promise.all([challenge(), challenge()]);
    expect(a.body.nonce).not.toBe(b.body.nonce);
    expect((await challenge({ version: 9 })).response.status).toBe(404);
    expect((await challenge({ transactionId: "not-a-transaction" })).response.status).toBe(400);
    expect((await post("/api/redeem/challenge", { articleId: "a1" })).status).toBe(400);
  });
});

describe("redeeming (US4 AS1-AS4, SC-008)", () => {
  it("gives the buyer the same version again without payment (200), even with the facilitator down", async () => {
    const c = (await challenge()).body;
    const response = await redeem(c);
    expect(response.status).toBe(200);
    const purchase = (await response.json()) as Record<string, unknown>;
    expect(purchase).toMatchObject({
      articleId: "a1",
      version: 1,
      markdown: BODY_1,
      transactionId: TX,
      hcs: { topicId: "0.0.1", sequence: 1 },
    });
    expect(purchase.bodySha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("still returns version 1 after version 2 is published", async () => {
    await addVersion(2, "# 版 2\n");
    const response = await redeem((await challenge()).body);
    expect(((await response.json()) as { markdown: string; version: number }).markdown).toBe(
      BODY_1,
    );
  });

  it("refuses a different key with 403: another public key, or the right key with a signature from another", async () => {
    const otherKey = privateKeyToAccount(OTHER).publicKey;
    const c1 = (await challenge()).body;
    expect((await redeem(c1, { publicKey: otherKey, key: OTHER })).status).toBe(403);
    const c2 = (await challenge()).body;
    expect((await redeem(c2, { key: OTHER })).status).toBe(403);
    // a failed attempt does not burn the nonce
    expect((await redeem(c2)).status).toBe(200);
  });

  it("refuses a signature over a different message (403)", async () => {
    const c = (await challenge()).body;
    expect((await redeem(c, { message: `${c.message}\nextra` })).status).toBe(403);
  });

  it("refuses an expired challenge with 401, and a nonce the server never issued", async () => {
    const c = (await challenge()).body;
    await db.prepare("UPDATE redeem_challenges SET expires_at = '2000-01-01T00:00:00.000Z'").run();
    const expired = await redeem(c);
    expect(expired.status).toBe(401);
    expect(((await expired.json()) as { error: string }).error).toBe("challenge_expired");
    expect((await redeem({ nonce: "f".repeat(64), message: "x" })).status).toBe(401);
  });

  it("answers 404 for a transaction with no purchase record", async () => {
    const other = "0.0.7162784-1796500000-000000001";
    const c = (await challenge({ transactionId: other })).body;
    const response = await redeem(c, { transactionId: other });
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: string }).error).toBe("no_purchase_record");
  });

  it("answers 402 when the transaction bought another version, not this one", async () => {
    await addVersion(2, "# 版 2\n");
    const c = (await challenge({ version: 2 })).body; // asks for version 2 with the transaction that paid for version 1
    const response = await redeem(c);
    expect(response.status).toBe(402);
    expect(((await response.json()) as { error: string }).error).toBe("not_purchased");
    expect(
      JSON.stringify(await (await redeem((await challenge({ version: 2 })).body)).text()),
    ).not.toContain("版 2");
  });

  it("answers 409 when the same challenge is used twice, and returns no body the second time", async () => {
    const c = (await challenge()).body;
    expect((await redeem(c)).status).toBe(200);
    const again = await redeem(c);
    expect(again.status).toBe(409);
    expect(await again.text()).not.toContain("引用できる一行");
  });

  it("never returns a body that no longer matches its recorded hash", async () => {
    tamperR2(bucket, "bodies/a1/v1.md", "tampered");
    const response = await redeem((await challenge()).body);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("tampered");
  });
});

describe("recovering a payment the server did not record (Mirror Node)", () => {
  const tx2 = "0.0.7162784-1796600000-000000001";
  const paid = (amount: number, payee = "0.0.11723619", success = true) => ({
    result: success ? "SUCCESS" : "INSUFFICIENT_TX_FEE",
    consensus_timestamp: "1796600005.000000000",
    nonce: 0,
    token_transfers: [
      { token_id: "0.0.429274", account: BUYER, amount: -amount },
      { token_id: "0.0.429274", account: payee, amount },
    ],
  });
  /** The server settled but never recorded it: no entitlement, only the order it saved before settling. */
  const lost = async (tx = tx2, withOrder = true) => {
    await db.prepare("DELETE FROM entitlements").run();
    await db.prepare("DELETE FROM orders").run();
    if (withOrder) {
      await db
        .prepare(
          `INSERT INTO orders (id, buyer_account_id, article_id, version, body_sha256, price_atomic, asset, network, pay_to, state, recovery_json, created_at)
           SELECT 'order-1', ?1, 'a1', 1, body_sha256, '10000', '0.0.429274', 'hedera:testnet', '0.0.11723619', 'settling', ?2, '2026-12-05T01:00:00.000Z'
           FROM article_versions WHERE article_id = 'a1' AND version = 1`,
        )
        .bind(BUYER, JSON.stringify({ payer: BUYER }))
        .run();
    }
    mirror.keys[BUYER] = PUBLIC_KEY;
    return (await challenge({ transactionId: tx })).body;
  };

  it("records the entitlement and returns the body when the transaction paid this version's author the full price", async () => {
    mirror.transactions[tx2] = paid(10000);
    const c = await lost();
    const response = await redeem(c, { transactionId: tx2 });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { markdown: string }).markdown).toBe(BODY_1);
    const row = await db
      .prepare("SELECT buyer_account_id FROM entitlements WHERE transaction_id = ?1")
      .bind(tx2)
      .first<{ buyer_account_id: string }>();
    expect(row?.buyer_account_id).toBe(BUYER);
  });

  it("does not accept a payment of less than the price, to another payee, or one that failed", async () => {
    for (const found of [paid(9999), paid(10000, "0.0.2002"), paid(10000, "0.0.11723619", false)]) {
      mirror.transactions[tx2] = found;
      const c = await lost();
      expect((await redeem(c, { transactionId: tx2 })).status).toBe(404);
    }
    expect(
      (await db.prepare("SELECT COUNT(*) AS n FROM entitlements").first<{ n: number }>())?.n,
    ).toBe(0);
  });

  it("does not recover a payment for a version whose purchase was never started (no saved order)", async () => {
    mirror.transactions[tx2] = paid(10000);
    const c = await lost(tx2, false);
    expect((await redeem(c, { transactionId: tx2 })).status).toBe(404);
  });

  it("settles the saved order when it recovers the payment", async () => {
    mirror.transactions[tx2] = paid(10000);
    await redeem(await lost(), { transactionId: tx2 });
    const order = await db
      .prepare("SELECT state, transaction_id FROM orders WHERE id = 'order-1'")
      .first<{ state: string; transaction_id: string }>();
    expect(order).toEqual({ state: "settled", transaction_id: tx2 });
  });

  it("needs the payer's own key: an account with an unsupported key type cannot redeem", async () => {
    mirror.transactions[tx2] = paid(10000);
    const c = await lost();
    mirror.keys[BUYER] = null;
    expect((await redeem(c, { transactionId: tx2 })).status).toBe(403);
  });
});
