import { beforeEach, describe, expect, it } from "vitest";
import {
  advanceOrder,
  consumeChallenge,
  createOrder,
  getOrder,
  getVersion,
  hasEntitlement,
  insertVersion,
  issueChallenge,
  markHcsPending,
  markSellable,
  settleOrder,
} from "../../../apps/api/src/storage/d1";
import { getBody, putBody } from "../../../apps/api/src/storage/r2";
import { bodyKey, sha256Hex } from "../../../packages/shared/src/index";
import { createFakeD1, createFakeR2, tamperR2 } from "./d1-fake";

let db: D1Database;

const seed = async () => {
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.example.eth', '0.0.7', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  await insertVersion(db, {
    articleId: "a1",
    version: 1,
    title: "t",
    previewJson: "{}",
    priceAtomic: "10000",
    bodySha256: "a".repeat(64),
    bodyR2Key: "k",
  });
};

const order = (id: string, buyer = "0.0.9") => ({
  id,
  buyerAccountId: buyer,
  articleId: "a1",
  version: 1,
  bodySha256: "a".repeat(64),
  priceAtomic: "10000",
  asset: "0.0.429274",
  network: "hedera:testnet",
  payTo: "0.0.7",
  createdAt: "2026-12-04T00:00:00Z",
});

beforeEach(async () => {
  db = createFakeD1();
  await seed();
});

describe("versions", () => {
  it("are immutable: the same (article, version) cannot be inserted twice", async () => {
    await expect(
      insertVersion(db, {
        articleId: "a1",
        version: 1,
        title: "other",
        previewJson: "{}",
        priceAtomic: "1",
        bodySha256: "b".repeat(64),
        bodyR2Key: "k2",
      }),
    ).rejects.toThrow(/UNIQUE/);
    expect((await getVersion(db, "a1", 1))?.title).toBe("t");
  });

  it("move stored -> hcs_pending -> sellable and need the HCS record to be sellable", async () => {
    expect((await getVersion(db, "a1", 1))?.state).toBe("stored");
    await markHcsPending(db, "a1", 1, "0.0.5@1700000000.1");
    const pending = await getVersion(db, "a1", 1);
    expect(pending).toMatchObject({ state: "hcs_pending", hcsSubmitTxId: "0.0.5@1700000000.1" });
    expect(
      await markSellable(db, "a1", 1, {
        topicId: "0.0.55",
        sequence: 3,
        consensusTimestamp: "1.0",
      }),
    ).toBe(true);
    expect(await getVersion(db, "a1", 1)).toMatchObject({ state: "sellable", hcsSequence: 3 });
    // a second confirmation of an already sellable version changes nothing
    expect(
      await markSellable(db, "a1", 1, {
        topicId: "0.0.55",
        sequence: 9,
        consensusTimestamp: "2.0",
      }),
    ).toBe(false);
    expect((await getVersion(db, "a1", 1))?.hcsSequence).toBe(3);
  });

  it("return null for a version that does not exist", async () => {
    expect(await getVersion(db, "a1", 2)).toBeNull();
  });
});

describe("orders", () => {
  it("allow one in-flight order per buyer and version, even under concurrency", async () => {
    const results = await Promise.all([createOrder(db, order("o1")), createOrder(db, order("o2"))]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    expect(await createOrder(db, order("o3", "0.0.10"))).not.toBeNull(); // another buyer is fine
  });

  it("only move forward along quoted -> verified -> settling -> settled", async () => {
    await createOrder(db, order("o1"));
    expect(await advanceOrder(db, "o1", "quoted", "settling")).toBe(false); // skipping a step
    expect(await advanceOrder(db, "o1", "quoted", "verified")).toBe(true);
    expect(await advanceOrder(db, "o1", "quoted", "verified")).toBe(false); // stale state
    expect(await advanceOrder(db, "o1", "verified", "settling", '{"recovery":true}')).toBe(true);
    expect((await getOrder(db, "o1"))?.recoveryJson).toBe('{"recovery":true}');
  });

  it("settle and create the entitlement together", async () => {
    await createOrder(db, order("o1"));
    await advanceOrder(db, "o1", "quoted", "verified");
    await advanceOrder(db, "o1", "verified", "settling");
    expect(await hasEntitlement(db, "0.0.9", "a1", 1)).toBe(false);
    expect(await settleOrder(db, order("o1"), "0.0.9@1.1", "pk", "t")).toBe(true);
    expect(await hasEntitlement(db, "0.0.9", "a1", 1)).toBe(true);
    expect(await getOrder(db, "o1")).toMatchObject({
      state: "settled",
      transactionId: "0.0.9@1.1",
    });
  });

  it("do not settle an order that is not settling, and create no entitlement", async () => {
    await createOrder(db, order("o1"));
    expect(await settleOrder(db, order("o1"), "0.0.9@1.1", "pk", "t")).toBe(false);
    expect(await hasEntitlement(db, "0.0.9", "a1", 1)).toBe(false);
  });

  it("refuse a transaction id that already paid for another order, leaving no partial state", async () => {
    await createOrder(db, order("o1"));
    await advanceOrder(db, "o1", "quoted", "verified");
    await advanceOrder(db, "o1", "verified", "settling");
    await settleOrder(db, order("o1"), "0.0.9@1.1", "pk", "t");

    await createOrder(db, order("o2", "0.0.10"));
    await advanceOrder(db, "o2", "quoted", "verified");
    await advanceOrder(db, "o2", "verified", "settling");
    expect(await settleOrder(db, order("o2", "0.0.10"), "0.0.9@1.1", "pk", "t")).toBe(false);
    expect((await getOrder(db, "o2"))?.state).toBe("settling");
    expect(await hasEntitlement(db, "0.0.10", "a1", 1)).toBe(false);
  });
});

describe("redeem challenges", () => {
  const challenge = {
    nonce: "n1",
    articleId: "a1",
    version: 1,
    origin: "https://x.example",
    expiresAt: "2026-12-04T00:10:00Z",
  };

  it("are consumed exactly once", async () => {
    await issueChallenge(db, challenge);
    expect(await consumeChallenge(db, "n1", "2026-12-04T00:05:00Z")).toBe("consumed");
    expect(await consumeChallenge(db, "n1", "2026-12-04T00:05:01Z")).toBe("reused");
  });

  it("tell expired and unknown nonces apart", async () => {
    await issueChallenge(db, challenge);
    expect(await consumeChallenge(db, "n1", "2026-12-04T00:11:00Z")).toBe("expired");
    expect(await consumeChallenge(db, "missing", "2026-12-04T00:05:00Z")).toBe("unknown");
  });

  it("let only one of two concurrent consumers win", async () => {
    await issueChallenge(db, challenge);
    const results = await Promise.all([
      consumeChallenge(db, "n1", "2026-12-04T00:05:00Z"),
      consumeChallenge(db, "n1", "2026-12-04T00:05:00Z"),
    ]);
    expect(results.filter((r) => r === "consumed")).toHaveLength(1);
  });
});

describe("R2 bodies", () => {
  it("use a fixed key per version and reject unsafe ids", () => {
    expect(bodyKey("a1", 2)).toBe("bodies/a1/v2.md");
    expect(() => bodyKey("../x", 1)).toThrow();
    expect(() => bodyKey("a1", 0)).toThrow();
  });

  it("hash the UTF-8 bytes of the body", async () => {
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex("記事")).toHaveLength(64);
  });

  it("store a body once, return it, and refuse to overwrite a version", async () => {
    const bucket = createFakeR2();
    const { key, sha256 } = await putBody(bucket, "a1", 1, "# body");
    expect(await getBody(bucket, key, sha256)).toBe("# body");
    await expect(putBody(bucket, "a1", 1, "# changed")).rejects.toThrow(/already exists/);
    expect(await getBody(bucket, "bodies/a1/v9.md", sha256)).toBeNull();
  });

  it("detect a stored body that no longer matches its recorded hash", async () => {
    const bucket = createFakeR2();
    const { key, sha256 } = await putBody(bucket, "a1", 1, "# body");
    tamperR2(bucket, key, "# tampered");
    await expect(getBody(bucket, key, sha256)).rejects.toThrow(/hash mismatch/);
  });
});
