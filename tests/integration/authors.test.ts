import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../apps/api/src/worker";
import { sha256Hex } from "../../packages/shared/src/index";
import { createFakeD1 } from "../unit/api/d1-fake";

// The author's own view (US3): who am I, my articles with the state of each version, and whether my
// payee account can receive the payment asset (FR-006, US3 AS4).

let db: D1Database;
let associated: Record<string, boolean>;
let mirrorDown = false;
const app = createApp({
  verifyAuthor: async (token) =>
    token.startsWith("author-") ? { authorId: token.slice(7) } : null,
});

const env = () =>
  ({
    DB: db,
    BODIES: {} as R2Bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
    HCS_TOPIC_ID: "0.0.1002",
  }) as unknown as CloudflareBindings;

const call = (method: string, path: string, token: string | null) =>
  app.request(
    path,
    { method, headers: token === null ? {} : { Authorization: `Bearer ${token}` } },
    env(),
  );

beforeEach(async () => {
  db = createFakeD1();
  associated = { "0.0.11723619": false };
  mirrorDown = false;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    if (mirrorDown) return new Response("{}", { status: 503 });
    const m = /accounts\/([\d.]+)\/tokens/.exec(
      String(typeof input === "string" || input instanceof URL ? input : input.url),
    );
    return Response.json({
      tokens: m && associated[m[1] ?? ""] ? [{ token_id: "0.0.429274" }] : [],
    });
  });
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 0, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  await db.prepare("INSERT INTO articles VALUES ('a2', 'u1', 'unlisted')").run();
  for (const [a, v, state] of [
    ["a1", 1, "sellable"],
    ["a1", 2, "stored"],
    ["a2", 1, "stored"],
  ] as const) {
    await db
      .prepare(
        `INSERT INTO article_versions (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key, state, hcs_topic_id, hcs_sequence)
         VALUES (?1, ?2, 'title', '{}', '10000', ?3, 'k', ?4, ?5, ?6)`,
      )
      .bind(
        a,
        v,
        "a".repeat(64),
        state,
        state === "sellable" ? "0.0.1" : null,
        state === "sellable" ? 1 : null,
      )
      .run();
  }
});
afterEach(() => vi.unstubAllGlobals());

describe("GET /api/me", () => {
  it("needs a login", async () => {
    expect((await call("GET", "/api/me", null)).status).toBe(401);
    expect((await call("GET", "/api/me/articles", null)).status).toBe(401);
  });

  it("tells a registered author their name and payee, and an unregistered login to ask the operator", async () => {
    const me = (await (await call("GET", "/api/me", "author-u1")).json()) as Record<
      string,
      unknown
    >;
    expect(me).toMatchObject({
      authorId: "u1",
      registered: true,
      sellerEnsName: "alice.fetchdog.eth",
      payToAccountId: "0.0.11723619",
    });
    const stranger = (await (await call("GET", "/api/me", "author-zzz")).json()) as Record<
      string,
      unknown
    >;
    expect(stranger).toEqual({ authorId: "zzz", registered: false });
  });
});

describe("GET /api/me/articles", () => {
  it("lists my versions with their state, and nobody else's", async () => {
    await db
      .prepare("INSERT INTO authors VALUES ('u2', 'bob.fetchdog.eth', '0.0.2002', 0, NULL)")
      .run();
    await db.prepare("INSERT INTO articles VALUES ('b1', 'u2', 'published')").run();
    await db
      .prepare(
        "INSERT INTO article_versions (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key) VALUES ('b1', 1, 'bob', '{}', '1', ?1, 'k')",
      )
      .bind("b".repeat(64))
      .run();
    const list = (await (await call("GET", "/api/me/articles", "author-u1")).json()) as {
      articleId: string;
      version: number;
      state: string;
      status: string;
      bodySha256: string;
      hcsTopicId: string | null;
    }[];
    expect(list.every((r) => /^[0-9a-f]{64}$/.test(r.bodySha256))).toBe(true);
    expect(list.every((r) => r.hcsTopicId === "0.0.1002")).toBe(true);
    expect(list.map((r) => [r.articleId, r.version, r.state, r.status])).toEqual([
      ["a2", 1, "stored", "unlisted"],
      ["a1", 2, "stored", "published"],
      ["a1", 1, "sellable", "published"],
    ]);
  });
});

describe("POST /api/me/check (FR-006)", () => {
  it("says why a payee that has not associated the asset cannot be paid, and what to do", async () => {
    const response = await call("POST", "/api/me/check", "author-u1");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      associated: boolean;
      tokenId: string;
      reason: string;
      nextStep: string;
    };
    expect(body.associated).toBe(false);
    expect(body.tokenId).toBe("0.0.429274");
    expect(body.reason).toContain("0.0.11723619");
    expect(body.reason).toContain("0.0.429274");
    expect(body.nextStep).toContain("関連付け");
    const row = await db
      .prepare("SELECT usdc_associated, usdc_checked_at FROM authors WHERE id = 'u1'")
      .first<{ usdc_associated: number; usdc_checked_at: string | null }>();
    expect(row?.usdc_associated).toBe(0);
    expect(row?.usdc_checked_at).not.toBeNull();
  });

  it("confirms an associated payee and remembers it", async () => {
    associated["0.0.11723619"] = true;
    const body = (await (await call("POST", "/api/me/check", "author-u1")).json()) as {
      associated: boolean;
    };
    expect(body.associated).toBe(true);
    const row = await db
      .prepare("SELECT usdc_associated FROM authors WHERE id = 'u1'")
      .first<{ usdc_associated: number }>();
    expect(row?.usdc_associated).toBe(1);
  });

  it("answers 503 without changing the stored result while the Mirror Node is down", async () => {
    mirrorDown = true;
    expect((await call("POST", "/api/me/check", "author-u1")).status).toBe(503);
    const row = await db
      .prepare("SELECT usdc_checked_at FROM authors WHERE id = 'u1'")
      .first<{ usdc_checked_at: string | null }>();
    expect(row?.usdc_checked_at).toBeNull();
  });

  it("is for a registered author", async () => {
    expect((await call("POST", "/api/me/check", null)).status).toBe(401);
    expect((await call("POST", "/api/me/check", "author-zzz")).status).toBe(403);
  });
});

describe("GET /api/me/articles/:articleId", () => {
  const markdown = "## 概要\n\n本文です。";
  const conditions = {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Ethereum Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: ["試算の失敗理由"],
    exclusions: ["ビルドの失敗"],
  };
  const bucket = (stored: Record<string, string>) =>
    ({
      get: async (key: string) =>
        key in stored ? { text: async () => stored[key] as string } : null,
    }) as unknown as R2Bucket;
  const callWith = (bodies: R2Bucket, path: string, token: string | null) =>
    app.request(path, { headers: token === null ? {} : { Authorization: `Bearer ${token}` } }, {
      ...(env() as unknown as Record<string, unknown>),
      BODIES: bodies,
    } as unknown as CloudflareBindings);

  beforeEach(async () => {
    await db.prepare("INSERT INTO articles VALUES ('c1', 'u1', 'published')").run();
    for (const [version, title, key] of [
      [1, "古い題名", "c1/1"],
      [2, "最新の題名", "c1/2"],
    ] as const) {
      await db
        .prepare(
          "INSERT INTO article_versions (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key) VALUES ('c1', ?1, ?2, ?3, '20000', ?4, ?5)",
        )
        .bind(version, title, JSON.stringify(conditions), await sha256Hex(markdown), key)
        .run();
    }
  });

  it("gives the latest version's manuscript back to its author", async () => {
    const response = await callWith(
      bucket({ "c1/1": "x", "c1/2": markdown }),
      "/api/me/articles/c1",
      "author-u1",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      articleId: "c1",
      version: 2,
      title: "最新の題名",
      priceAtomic: "20000",
      conditions,
      markdown,
    });
  });

  it("needs a login", async () => {
    expect((await callWith(bucket({}), "/api/me/articles/c1", null)).status).toBe(401);
  });

  it("answers 404 for someone else's article and for one that does not exist", async () => {
    await db
      .prepare("INSERT INTO authors VALUES ('u2', 'bob.fetchdog.eth', '0.0.2002', 0, NULL)")
      .run();
    const stored = bucket({ "c1/2": markdown });
    expect((await callWith(stored, "/api/me/articles/c1", "author-u2")).status).toBe(404);
    expect((await callWith(stored, "/api/me/articles/nope", "author-u1")).status).toBe(404);
  });

  it("does not return a body whose stored hash no longer matches", async () => {
    const response = await callWith(
      bucket({ "c1/2": "書き換えられた本文" }),
      "/api/me/articles/c1",
      "author-u1",
    );
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("書き換えられた");
  });
});
