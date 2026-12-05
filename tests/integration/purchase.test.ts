import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { createFakeD1, createFakeR2, tamperR2 } from "../unit/api/d1-fake";
import { createStubFacilitator, type StubFacilitator } from "./stub-facilitator";

// Purchase flow end to end against the real Hono app, a real SQLite schema, an in-memory R2, the
// stub facilitator and a fake Mirror Node (FR-017, FR-018, FR-020; research R-13).

const ARTICLE = "article-1";
const PRICE = "10000";
const PAY_TO = "0.0.1001";
const BUYER = "0.0.5005";
const ASSET = "0.0.429274";
const BODY = "# 記事\n\n## 引用できる一行\n\n> 権限の追加は上書きではない。\n";

let db: D1Database;
let bucket: R2Bucket;
let facilitator: StubFacilitator;
let mirrorKeyStatus = 200;
let failSettleWithNetworkError = false;
let app = createApp();

const env = () =>
  ({
    DB: db,
    BODIES: bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: facilitator.baseUrl,
    PAYMENT_ASSET: ASSET,
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
  }) as unknown as CloudflareBindings;

const route: typeof fetch = async (input, init) => {
  const request = new Request(
    typeof input === "string" || input instanceof URL ? input : input.url,
    init,
  );
  const url = new URL(request.url);
  if (url.origin === "http://mirror.stub") {
    return url.pathname.startsWith("/api/v1/accounts/")
      ? new Response(
          JSON.stringify({
            account: url.pathname.split("/").pop(),
            key: { _type: "ECDSA_SECP256K1", key: `02${"ab".repeat(32)}` },
          }),
          { status: mirrorKeyStatus },
        )
      : new Response("{}", { status: 404 });
  }
  if (failSettleWithNetworkError && url.pathname === "/settle") throw new TypeError("network down");
  return facilitator.fetch(input, init);
};

const seedVersion = async (state: "sellable" | "stored" = "sellable") => {
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.example.eth', ?1, 1, NULL)")
    .bind(PAY_TO)
    .run();
  await db.prepare("INSERT INTO articles VALUES (?1, 'u1', 'published')").bind(ARTICLE).run();
  const stored = await putBody(bucket, ARTICLE, 1, BODY);
  await insertVersion(db, {
    articleId: ARTICLE,
    version: 1,
    title: "所有者なのに NoPermission",
    previewJson: JSON.stringify({
      sdk: "@bloxchain/sdk",
      sdkVersion: "2.0.2",
      environment: "Ethereum Sepolia",
      operation: "cancelTimeLockExecution(txId)",
      evidenceKinds: ["実行前の試算の失敗理由"],
      exclusions: ["ビルド・コンパイル・型検査の段階で失敗するケース"],
    }),
    priceAtomic: PRICE,
    bodySha256: stored.sha256,
    bodyR2Key: stored.key,
  });
  if (state === "sellable") {
    await markSellable(db, ARTICLE, 1, {
      topicId: "0.0.1002",
      sequence: 1,
      consensusTimestamp: "1796400000.000000001",
    });
  }
  return stored;
};

beforeEach(() => {
  db = createFakeD1();
  bucket = createFakeR2();
  facilitator = createStubFacilitator();
  mirrorKeyStatus = 200;
  failSettleWithNetworkError = false;
  app = createApp();
  vi.stubGlobal("fetch", route);
});
afterEach(() => vi.unstubAllGlobals());

const contentUrl = `/api/articles/${ARTICLE}/versions/1/content`;

const quote = (buyer: string | null = BUYER) =>
  app.request(contentUrl, { headers: buyer === null ? {} : { "X-Buyer-Account": buyer } }, env());

interface PaymentRequiredJson {
  x402Version: number;
  accepts: Array<Record<string, unknown> & { extra: Record<string, unknown> }>;
}
const decodeHeader = <T = PaymentRequiredJson>(value: string | null): T =>
  JSON.parse(atob(value ?? "")) as T;

let nonce = 0;
const signedHeaders = (required: PaymentRequiredJson, orderId: string, payer = BUYER) => ({
  "X-Order-Id": orderId,
  "PAYMENT-SIGNATURE": btoa(
    JSON.stringify({
      x402Version: 2,
      accepted: required.accepts[0],
      payload: { payer, nonce: ++nonce },
    }),
  ),
});

/** Quote, then pay once: what a buyer does. Returns every step. */
async function buy(payer = BUYER, tweak?: (h: Record<string, string>) => Record<string, string>) {
  const first = await quote(payer);
  const required = decodeHeader(first.headers.get("PAYMENT-REQUIRED"));
  const body = (await first.json()) as { orderId: string };
  const headers = tweak
    ? tweak(signedHeaders(required, body.orderId, payer))
    : signedHeaders(required, body.orderId, payer);
  const paid = await app.request(
    contentUrl,
    { headers: { "X-Buyer-Account": payer, ...headers } },
    env(),
  );
  return { first, required, orderId: body.orderId, headers, paid };
}

const orderState = async (id: string) =>
  (await db.prepare("SELECT state FROM orders WHERE id = ?1").bind(id).first<{ state: string }>())
    ?.state;
const entitlements = async () =>
  (await db.prepare("SELECT * FROM entitlements").all<{ transaction_id: string }>()).results;

describe("402 quote bound to an order", () => {
  it("answers 402 with x402 v2 requirements that fix price, asset, network, payTo, version and hash", async () => {
    const stored = await seedVersion();
    const response = await quote();
    expect(response.status).toBe(402);
    const required = decodeHeader(response.headers.get("PAYMENT-REQUIRED"));
    expect(required.x402Version).toBe(2);
    expect(required.accepts).toHaveLength(1);
    expect(required.accepts[0]).toMatchObject({
      scheme: "exact",
      network: "hedera:testnet",
      asset: ASSET,
      amount: PRICE,
      payTo: PAY_TO,
    });
    expect(required.accepts[0].extra.feePayer).toBe("0.0.7162784");
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      articleId: ARTICLE,
      version: 1,
      bodySha256: stored.sha256,
      priceAtomic: PRICE,
      asset: ASSET,
      network: "hedera:testnet",
      payTo: PAY_TO,
    });
    expect(await orderState(body.orderId as string)).toBe("quoted");
    expect(JSON.stringify(body)).not.toContain("権限の追加");
  });

  it("needs a valid buyer account to quote", async () => {
    await seedVersion();
    expect((await quote(null)).status).toBe(400);
    expect((await quote("not-an-account")).status).toBe(400);
  });

  it("does not sell a version that is not sellable yet, or one that does not exist", async () => {
    await seedVersion("stored");
    expect((await quote()).status).toBe(404);
    const missing = await app.request(
      `/api/articles/nope/versions/1/content`,
      { headers: { "X-Buyer-Account": BUYER } },
      env(),
    );
    expect(missing.status).toBe(404);
  });

  it("offers the same order again to a buyer who quoted and never paid (no ten-minute block)", async () => {
    await seedVersion();
    const first = await quote();
    expect(first.status).toBe(402);
    const second = await quote();
    expect(second.status).toBe(402);
    expect(((await second.json()) as { orderId: string }).orderId).toBe(
      ((await first.json()) as { orderId: string }).orderId,
    );
    const count = await db.prepare("SELECT COUNT(*) AS n FROM orders").first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("frees the slot of an order that was verified but never settled once it goes stale", async () => {
    await seedVersion();
    const { orderId } = (await (await quote()).json()) as { orderId: string };
    await db.prepare("UPDATE orders SET state = 'verified' WHERE id = ?1").bind(orderId).run();
    expect((await quote()).status).toBe(409); // in flight
    await db.prepare("UPDATE orders SET created_at = '2000-01-01T00:00:00.000Z'").run();
    expect((await quote()).status).toBe(402);
  });
});

describe("paying", () => {
  it("verifies, checks the body hash, settles once and returns the body (200)", async () => {
    const stored = await seedVersion();
    const { paid, orderId } = await buy();
    expect(paid.status).toBe(200);
    const purchase = (await paid.json()) as { transactionId: string } & Record<string, unknown>;
    expect(purchase).toMatchObject({
      articleId: ARTICLE,
      version: 1,
      markdown: BODY,
      bodySha256: stored.sha256,
      hcs: { topicId: "0.0.1002", sequence: 1 },
    });
    expect(purchase.transactionId).toMatch(/^0\.0\.\d+-\d+-\d{9}$/);
    expect(decodeHeader<{ success: boolean }>(paid.headers.get("PAYMENT-RESPONSE")).success).toBe(
      true,
    );
    expect(facilitator.settlements).toHaveLength(1);
    expect(facilitator.settlements[0]).toMatchObject({ payTo: PAY_TO, amount: PRICE });
    expect(await orderState(orderId)).toBe("settled");
    const rows = await entitlements();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.transaction_id).toBe(purchase.transactionId);
  });

  it("never settles when the stored body no longer matches its recorded hash (FR-017)", async () => {
    await seedVersion();
    tamperR2(bucket, "bodies/article-1/v1.md", "tampered");
    const { paid, orderId } = await buy();
    expect(paid.status).toBe(500);
    expect(facilitator.calls.settle).toBe(0);
    expect(await orderState(orderId)).toBe("failed");
    expect(await entitlements()).toHaveLength(0);
    expect(JSON.stringify(await paid.json())).not.toContain("tampered");
  });

  it("does not settle a payment the facilitator rejects", async () => {
    await seedVersion();
    facilitator.mode = "verify_invalid";
    const { paid, orderId } = await buy();
    expect(paid.status).toBe(402);
    expect(paid.headers.get("PAYMENT-REQUIRED")).not.toBeNull();
    expect(facilitator.calls.settle).toBe(0);
    expect(await orderState(orderId)).toBe("quoted");
  });

  it("does not settle a payment from a different account than the quote was made for", async () => {
    await seedVersion();
    const { paid } = await buy(BUYER, (h) => {
      const payload = JSON.parse(atob(h["PAYMENT-SIGNATURE"] ?? ""));
      payload.payload.payer = "0.0.6006";
      return { ...h, "PAYMENT-SIGNATURE": btoa(JSON.stringify(payload)) };
    });
    // The stub reads the payer from the payload; the API must compare it with the order's buyer.
    expect(paid.status).toBe(402);
    expect(facilitator.calls.settle).toBe(0);
  });

  it("refuses a payment whose requirements are not the ones quoted", async () => {
    await seedVersion();
    const { paid } = await buy(BUYER, (h) => {
      const payload = JSON.parse(atob(h["PAYMENT-SIGNATURE"] ?? ""));
      payload.accepted.payTo = "0.0.9999";
      return { ...h, "PAYMENT-SIGNATURE": btoa(JSON.stringify(payload)) };
    });
    expect(paid.status).toBe(402);
    expect(facilitator.calls.settle).toBe(0);
  });

  it("asks for a new quote when the price or version changed after quoting", async () => {
    await seedVersion();
    const first = await quote();
    const required = decodeHeader(first.headers.get("PAYMENT-REQUIRED"));
    const { orderId } = (await first.json()) as { orderId: string };
    await db.prepare("UPDATE article_versions SET price_atomic = '20000'").run();
    const paid = await app.request(
      contentUrl,
      { headers: { "X-Buyer-Account": BUYER, ...signedHeaders(required, orderId) } },
      env(),
    );
    expect(paid.status).toBe(409);
    expect(((await paid.json()) as { error: string }).error).toBe("quote_changed");
    expect(facilitator.calls.settle).toBe(0);
  });

  it("stops before paying when the buyer's key cannot be used for a later signature check (R-15)", async () => {
    await seedVersion();
    mirrorKeyStatus = 404;
    const { paid } = await buy();
    expect(paid.status).toBe(402);
    expect(facilitator.calls.settle).toBe(0);
  });
});

describe("concurrency and recovery (SC-004)", () => {
  it("gives two simultaneous quotes the same order, so only one payment can ever settle", async () => {
    await seedVersion();
    const [a, b] = await Promise.all([quote(), quote()]);
    expect([a.status, b.status]).toEqual([402, 402]);
    const ids = await Promise.all(
      [a, b].map(async (r) => ((await r.json()) as { orderId: string }).orderId),
    );
    expect(ids[0]).toBe(ids[1]);
  });

  it("settles once when the same signed payment is sent twice at the same time", async () => {
    await seedVersion();
    const first = await quote();
    const required = decodeHeader(first.headers.get("PAYMENT-REQUIRED"));
    const { orderId } = (await first.json()) as { orderId: string };
    const headers = { "X-Buyer-Account": BUYER, ...signedHeaders(required, orderId) };
    const resume = facilitator.pauseSettlements();
    const one = app.request(contentUrl, { headers }, env());
    const two = app.request(contentUrl, { headers }, env());
    await vi.waitFor(() => expect(facilitator.calls.settle).toBeGreaterThanOrEqual(1));
    resume();
    const statuses = [(await one).status, (await two).status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(facilitator.settlements).toHaveLength(1);
    expect(await entitlements()).toHaveLength(1);
  });

  it("keeps one transfer and one entitlement when the client never saw the response, and does not hand the body to a replay", async () => {
    await seedVersion();
    const { headers, orderId, paid } = await buy();
    expect(paid.status).toBe(200); // the client disconnects here: it never reads this response
    const replay = await app.request(
      contentUrl,
      { headers: { "X-Buyer-Account": BUYER, ...headers } },
      env(),
    );
    expect(replay.status).toBe(409);
    const body = (await replay.json()) as Record<string, unknown>;
    expect(body.error).toBe("already_settled");
    expect(JSON.stringify(body)).not.toContain("権限の追加");
    expect(facilitator.settlements).toHaveLength(1);
    expect(await entitlements()).toHaveLength(1);
    expect(await orderState(orderId)).toBe("settled");
    // A fresh quote for a bought version is refused as well: use the redeem route instead.
    const again = await quote();
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: string }).error).toBe("already_purchased");
  });
});

describe("facilitator trouble (FR-020)", () => {
  it("answers 503 when the facilitator is down, and the buyer can try again later", async () => {
    await seedVersion();
    // Warm up: a cold start needs the facilitator once, to learn the fee payer (then 503 at quote).
    expect((await quote("0.0.7007")).status).toBe(402);
    facilitator.mode = "down";
    const { paid, orderId } = await buy();
    expect(paid.status).toBe(503);
    expect(facilitator.settlements).toHaveLength(0);
    expect(await orderState(orderId)).toBe("failed");
    facilitator.mode = "ok";
    expect((await buy()).paid.status).toBe(200);
  });

  it("keeps free search working while the facilitator is down", async () => {
    await seedVersion();
    facilitator.mode = "down";
    const response = await app.request("/api/articles?q=NoPermission", {}, env());
    expect(response.status).toBe(200);
    const previews = (await response.json()) as Array<Record<string, unknown>>;
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({
      id: ARTICLE,
      version: 1,
      sellerEnsName: "alice.fetchdog.example.eth",
      priceAtomic: PRICE,
      hcs: { topicId: "0.0.1002", sequence: 1 },
    });
    expect(JSON.stringify(previews)).not.toContain("権限の追加");
  });

  it("does not take the money back or grant access when settlement fails", async () => {
    await seedVersion();
    facilitator.mode = "settle_fail";
    const { paid, orderId } = await buy();
    expect([402, 503]).toContain(paid.status);
    expect(facilitator.settlements).toHaveLength(0);
    expect(await entitlements()).toHaveLength(0);
    expect(await orderState(orderId)).toBe("failed");
  });

  it("leaves the order settling, grants nothing and says 503 when settlement may or may not have happened", async () => {
    await seedVersion();
    failSettleWithNetworkError = true;
    const { paid, orderId } = await buy();
    expect(paid.status).toBe(503);
    expect(await orderState(orderId)).toBe("settling");
    expect(await entitlements()).toHaveLength(0);
    // The in-flight slot stays taken: a second quote must not allow a second payment.
    expect((await quote()).status).toBe(409);
  });
});

describe("free preview of one version", () => {
  it("returns the public preview, with no paid body, even while the facilitator is down", async () => {
    await seedVersion();
    facilitator.mode = "down";
    const response = await app.request(`/api/articles/${ARTICLE}/versions/1`, {}, env());
    expect(response.status).toBe(200);
    const preview = (await response.json()) as Record<string, unknown>;
    expect(preview).toMatchObject({ id: ARTICLE, version: 1, priceAtomic: PRICE });
    expect(JSON.stringify(preview)).not.toContain("権限の追加");
  });

  it("is 404 for a version that is not sellable or does not exist", async () => {
    await seedVersion("stored");
    expect((await app.request(`/api/articles/${ARTICLE}/versions/1`, {}, env())).status).toBe(404);
    expect((await app.request(`/api/articles/${ARTICLE}/versions/9`, {}, env())).status).toBe(404);
  });
});

describe("all versions of one article", () => {
  it("lists every sellable version, newest first, with only public information", async () => {
    await seedVersion();
    const bodyTwo = await putBody(bucket, ARTICLE, 2, "# 版 2\n");
    await insertVersion(db, {
      articleId: ARTICLE,
      version: 2,
      title: "v2",
      previewJson: JSON.stringify({
        sdk: "s",
        sdkVersion: "1",
        environment: "e",
        operation: "o",
        evidenceKinds: ["k"],
        exclusions: [],
      }),
      priceAtomic: "20000",
      bodySha256: bodyTwo.sha256,
      bodyR2Key: bodyTwo.key,
    });
    await insertVersion(db, {
      articleId: ARTICLE,
      version: 3,
      title: "not confirmed yet",
      previewJson: "{}",
      priceAtomic: "1",
      bodySha256: "c".repeat(64),
      bodyR2Key: "k",
    });
    await markSellable(db, ARTICLE, 2, {
      topicId: "0.0.1002",
      sequence: 2,
      consensusTimestamp: "1796400001.000000001",
    });
    const response = await app.request(`/api/articles/${ARTICLE}/versions`, {}, env());
    expect(response.status).toBe(200);
    const list = (await response.json()) as { version: number; priceAtomic: string }[];
    expect(list.map((v) => [v.version, v.priceAtomic])).toEqual([
      [2, "20000"],
      [1, PRICE],
    ]);
    expect(JSON.stringify(list)).not.toContain("版 2");
  });

  it("is 404 for an article with nothing for sale, or one that is unlisted", async () => {
    expect((await app.request("/api/articles/nope/versions", {}, env())).status).toBe(404);
    await seedVersion();
    await db.prepare("UPDATE articles SET status = 'unlisted'").run();
    expect((await app.request(`/api/articles/${ARTICLE}/versions`, {}, env())).status).toBe(404);
  });
});

describe("free search", () => {
  it("lists previews of sellable versions only, and finds by title or conditions", async () => {
    await seedVersion("stored");
    expect(await (await app.request("/api/articles", {}, env())).json()).toEqual([]);
  });

  it("treats a search text as text, not as a pattern", async () => {
    await seedVersion();
    const all = await app.request(`/api/articles?q=${encodeURIComponent("%")}`, {}, env());
    expect(await all.json()).toEqual([]);
    const injection = await app.request(
      `/api/articles?q=${encodeURIComponent("' OR 1=1 --")}`,
      {},
      env(),
    );
    expect(await injection.json()).toEqual([]);
  });
});
