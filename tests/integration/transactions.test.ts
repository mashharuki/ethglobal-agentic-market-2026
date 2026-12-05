import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { createApp } from "../../apps/api/src/worker";
import { createFakeD1 } from "../unit/api/d1-fake";

// The public transaction list is for the live demo (FR-023, US5 AS5): when, which article version,
// and the transaction to look at. Never the body, the buyer's key, a signature or the buyer.

let db: D1Database;
let mirrorDown = false;
const app = createApp();
const env = () =>
  ({
    DB: db,
    BODIES: {} as R2Bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
  }) as unknown as CloudflareBindings;

const TX1 = "0.0.7162784-1796434537-772146580";
const TX2 = "0.0.7162784-1796500000-000000001";

const addEntitlement = (tx: string, buyer: string, createdAt: string) =>
  db
    .prepare("INSERT INTO entitlements VALUES (?1, 'a1', 1, ?2, ?3, ?4)")
    .bind(buyer, tx, `02${"ab".repeat(32)}`, createdAt)
    .run();

beforeEach(async () => {
  db = createFakeD1();
  mirrorDown = false;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (mirrorDown) return new Response("{}", { status: 503 });
    const tx = url.pathname.split("/").pop() ?? "";
    return Response.json({
      transactions: [
        {
          result: "SUCCESS",
          consensus_timestamp: tx === TX1 ? "1796434543.608163030" : "1796500005.000000002",
          nonce: 0,
          token_transfers: [{ token_id: "0.0.429274", account: "0.0.11723619", amount: 10000 }],
        },
      ],
    });
  });
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  await insertVersion(db, {
    articleId: "a1",
    version: 1,
    title: "t",
    previewJson: "{}",
    priceAtomic: "10000",
    bodySha256: "a".repeat(64),
    bodyR2Key: "bodies/a1/v1.md",
  });
  await markSellable(db, "a1", 1, {
    topicId: "0.0.1",
    sequence: 1,
    consensusTimestamp: "1.000000001",
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/transactions", () => {
  it("lists past purchases newest first, with only the article version, the transaction and its time", async () => {
    await addEntitlement(TX1, "0.0.5005", "2026-12-05T01:35:45.000Z");
    await addEntitlement(TX2, "0.0.6006", "2026-12-06T10:00:00.000Z");
    const response = await app.request("/api/transactions", {}, env());
    expect(response.status).toBe(200);
    const list = (await response.json()) as Record<string, unknown>[];
    expect(list.map((t) => t.transactionId)).toEqual([TX2, TX1]);
    expect(list[1]).toEqual({
      articleId: "a1",
      version: 1,
      transactionId: TX1,
      title: "t",
      sellerEnsName: "alice.fetchdog.eth",
      priceAtomic: "10000",
      consensusTimestamp: "1796434543.608163030",
    });
  });

  it("shows the title and price of the purchased version after a new version goes on sale", async () => {
    await addEntitlement(TX1, "0.0.5005", "2026-12-05T01:35:45.000Z");
    await db
      .prepare(`INSERT INTO article_versions (article_id,version,title,preview_json,price_atomic,body_sha256,body_r2_key,hcs_topic_id,hcs_sequence,state)
      SELECT article_id,2,'revised',preview_json,'50000',body_sha256,'v2.md',hcs_topic_id,2,state FROM article_versions WHERE article_id='a1' AND version=1`)
      .run();
    expect(await (await app.request("/api/transactions", {}, env())).json()).toMatchObject([
      { title: "t", version: 1, priceAtomic: "10000" },
    ]);
  });

  it("never exposes the body, a key, a signature or who bought", async () => {
    await addEntitlement(TX1, "0.0.5005", "2026-12-05T01:35:45.000Z");
    const text = await (await app.request("/api/transactions", {}, env())).text();
    for (const secret of ["0.0.5005", "abab", "markdown", "signature", "public", "buyer"]) {
      expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });

  it("is empty when nothing was bought, and does not need the Mirror Node to list", async () => {
    expect(await (await app.request("/api/transactions", {}, env())).json()).toEqual([]);
    await addEntitlement(TX1, "0.0.5005", "2026-12-05T01:35:45.000Z");
    mirrorDown = true;
    const list = (await (await app.request("/api/transactions", {}, env())).json()) as {
      transactionId: string;
      consensusTimestamp: string;
    }[];
    expect(list).toHaveLength(1);
    // the stored time stands in until the Mirror Node answers
    expect(list[0]?.consensusTimestamp).toMatch(/^\d+\.\d{9}$/);
  });

  it("returns at most 50 transactions", async () => {
    for (let i = 0; i < 55; i += 1) {
      await addEntitlement(
        `0.0.7162784-1796500000-${String(i).padStart(9, "0")}`,
        `0.0.${1000 + i}`,
        `2026-12-06T10:${String(i).padStart(2, "0")}:00.000Z`,
      );
    }
    mirrorDown = true;
    const list = (await (await app.request("/api/transactions", {}, env())).json()) as unknown[];
    expect(list).toHaveLength(50);
  });
});
