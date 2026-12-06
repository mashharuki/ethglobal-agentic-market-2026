import { beforeEach, describe, expect, it, vi } from "vitest";
import { markSellable } from "../../apps/api/src/storage/d1";
import { createApp } from "../../apps/api/src/worker";
import { sha256Hex } from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2 } from "../unit/api/d1-fake";

// US3: an author posts an article with its verification conditions, revises it into new versions,
// and unlists it. Versions never change, and only the owner may touch an article (FR-001, FR-002,
// FR-005; US3 AS1-AS3). Login is a stub: the token "author-<id>" is the author with that id.

let db: D1Database;
let bucket: R2Bucket;
const app = createApp({
  verifyAuthor: async (token) =>
    token.startsWith("author-") ? { authorId: token.slice(7) } : null,
});

const env = () =>
  ({
    OPERATOR_API_TOKEN: "operator-fixture",
    DB: db,
    BODIES: bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
    HCS_TOPIC_ID: "0.0.1002",
  }) as unknown as CloudflareBindings;

const manuscript = (over: Record<string, unknown> = {}) => ({
  title: "所有者なのに NoPermission",
  markdown: "# 本文\n\n引用できる一行\n",
  priceAtomic: "10000",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Ethereum Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: ["実行前の試算の失敗理由"],
    exclusions: ["ビルドの失敗"],
  },
  ...over,
});

const call = (method: string, path: string, token: string | null, body?: unknown) =>
  app.request(
    path,
    {
      method,
      headers: {
        "content-type": "application/json",
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env(),
  );

const post = (token: string | null, body: unknown = manuscript()) =>
  call("POST", "/api/articles", token, body);

const created = async (token = "author-u1", body: unknown = manuscript()) => {
  const response = await post(token, body);
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    version: number;
    bodySha256: string;
    hcsTopicId: string | null;
  };
};

describe("what a saved version tells the author's wallet", () => {
  it("returns the topic to record into, so the wallet can write the HCS record", async () => {
    const first = await created();
    expect(first.hcsTopicId).toBe("0.0.1002");
    const revision = await call("PUT", `/api/articles/${first.id}`, "author-u1", manuscript());
    expect(((await revision.json()) as { hcsTopicId: string }).hcsTopicId).toBe("0.0.1002");
  });
});

const versions = async (id: string) =>
  (
    await db
      .prepare(
        "SELECT version, body_sha256, price_atomic, state FROM article_versions WHERE article_id = ?1 ORDER BY version",
      )
      .bind(id)
      .all<{
        version: number;
        body_sha256: string;
        price_atomic: string;
        state: string;
      }>()
  ).results;

beforeEach(async () => {
  db = createFakeD1();
  bucket = createFakeR2();
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 1, NULL)")
    .run();
  await db
    .prepare("INSERT INTO authors VALUES ('u2', 'bob.fetchdog.eth', '0.0.2002', 1, NULL)")
    .run();
});

describe("posting (FR-001, FR-002, US3 AS1)", () => {
  it("needs a logged-in author who is registered", async () => {
    expect((await post(null)).status).toBe(401);
    expect((await post("not-an-author")).status).toBe(401);
    const unknown = await post("author-nobody");
    expect(unknown.status).toBe(403);
    expect(((await unknown.json()) as { error: string; authorId: string }).error).toBe(
      "author_not_registered",
    );
  });

  it("refuses a manuscript with missing conditions and lists every missing item, storing nothing", async () => {
    const response = await post(
      "author-u1",
      manuscript({ conditions: { sdk: "x" }, priceAtomic: "free" }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { missing: string[] };
    expect(body.missing).toEqual([
      "priceAtomic",
      "conditions.sdkVersion",
      "conditions.environment",
      "conditions.operation",
      "conditions.evidenceKinds",
      "conditions.exclusions",
    ]);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM articles").first<{ n: number }>())?.n).toBe(
      0,
    );
  });

  it("stores version 1 with the hash of the body, not yet sellable until its HCS record is confirmed", async () => {
    const { id, version, bodySha256 } = await created();
    expect(version).toBe(1);
    expect(bodySha256).toBe(await sha256Hex(manuscript().markdown));
    expect(await versions(id)).toEqual([
      { version: 1, body_sha256: bodySha256, price_atomic: "10000", state: "stored" },
    ]);
    expect(await (await app.request("/api/articles", {}, env())).json()).toEqual([]);
    expect(
      (
        await app.request(
          `/api/articles/${id}/versions/1/content`,
          { headers: { "X-Buyer-Account": "0.0.5005" } },
          env(),
        )
      ).status,
    ).toBe(404);
    const stored = await bucket.get(`bodies/${id}/v1.md`);
    expect(await stored?.text()).toBe(manuscript().markdown);
  });

  it("does not trust fields it does not know: the article belongs to the logged-in author", async () => {
    const { id } = await created("author-u1", { ...manuscript(), authorId: "u2" });
    const row = await db
      .prepare("SELECT author_id FROM articles WHERE id = ?1")
      .bind(id)
      .first<{ author_id: string }>();
    expect(row?.author_id).toBe("u1");
  });

  it("refuses a body that is too large", async () => {
    const response = await post("author-u1", manuscript({ markdown: "x".repeat(600_000) }));
    expect(response.status).toBe(413);
  });
});

describe("revising (FR-005, US3 AS3)", () => {
  it("makes version 2 and leaves version 1 exactly as it was", async () => {
    const first = await created();
    const before = await versions(first.id);
    const response = await call(
      "PUT",
      `/api/articles/${first.id}`,
      "author-u1",
      manuscript({ markdown: "# 改訂\n", priceAtomic: "20000" }),
    );
    expect(response.status).toBe(201);
    const second = (await response.json()) as { version: number; bodySha256: string };
    expect(second.version).toBe(2);
    expect(second.bodySha256).not.toBe(first.bodySha256);
    const after = await versions(first.id);
    expect(after[0]).toEqual(before[0]);
    expect(after).toHaveLength(2);
    expect(after[1]).toMatchObject({ version: 2, price_atomic: "20000", state: "stored" });
    expect(await (await bucket.get(`bodies/${first.id}/v1.md`))?.text()).toBe(
      manuscript().markdown,
    );
    expect(await (await bucket.get(`bodies/${first.id}/v2.md`))?.text()).toBe("# 改訂\n");
  });

  it("is only for the owner (403), and checks the manuscript (422) and the article (404)", async () => {
    const { id } = await created();
    expect((await call("PUT", `/api/articles/${id}`, "author-u2", manuscript())).status).toBe(403);
    expect((await call("PUT", `/api/articles/${id}`, null, manuscript())).status).toBe(401);
    expect(
      (await call("PUT", `/api/articles/${id}`, "author-u1", manuscript({ title: "" }))).status,
    ).toBe(422);
    expect((await call("PUT", "/api/articles/nope", "author-u1", manuscript())).status).toBe(404);
    expect(await versions(id)).toHaveLength(1);
  });
});

describe("unlisting (FR-005)", () => {
  it("removes the article from search and new sales, and keeps what buyers already own", async () => {
    const { id } = await created();
    await markSellable(db, id, 1, {
      topicId: "0.0.1",
      sequence: 1,
      consensusTimestamp: "1.000000001",
    });
    await db
      .prepare(
        "INSERT INTO entitlements VALUES ('0.0.5005', ?1, 1, '0.0.7162784-1796434537-772146580', ?2, '2026-12-05T01:00:00.000Z')",
      )
      .bind(id, `02${"ab".repeat(32)}`)
      .run();
    expect(
      ((await (await app.request("/api/articles", {}, env())).json()) as unknown[]).length,
    ).toBe(1);

    expect((await call("DELETE", `/api/articles/${id}`, "author-u1")).status).toBe(204);

    expect(await (await app.request("/api/articles", {}, env())).json()).toEqual([]);
    const sale = await app.request(
      `/api/articles/${id}/versions/1/content`,
      { headers: { "X-Buyer-Account": "0.0.6006" } },
      env(),
    );
    expect(sale.status).toBe(404);
    expect(
      (await db.prepare("SELECT COUNT(*) AS n FROM entitlements").first<{ n: number }>())?.n,
    ).toBe(1);
    expect((await versions(id))[0]?.state).toBe("sellable");
  });

  it("is only for the owner", async () => {
    const { id } = await created();
    expect((await call("DELETE", `/api/articles/${id}`, "author-u2")).status).toBe(403);
    expect((await call("DELETE", `/api/articles/${id}`, null)).status).toBe(401);
    expect((await call("DELETE", "/api/articles/nope", "author-u1")).status).toBe(404);
    const row = await db
      .prepare("SELECT status FROM articles WHERE id = ?1")
      .bind(id)
      .first<{ status: string }>();
    expect(row?.status).toBe("published");
  });
});

describe("articles with public excerpts", () => {
  it("keeps the latest compatible version discoverable by old clients after conversion", async () => {
    const { id } = await created();
    const record = { topicId: "0.0.1", sequence: 1, consensusTimestamp: "1.000000001" };
    await markSellable(db, id, 1, record);
    const free = "I tested the new version.";
    const revision = await call("PUT", `/api/articles/${id}`, "author-u1", {
      title: "New version",
      priceAtomic: "10000",
      markdown: free,
      publicPreview: { topics: [], excerpt: free },
    });
    expect(revision.status).toBe(201);
    await markSellable(db, id, 2, { ...record, sequence: 2 });
    expect(await (await app.request("/api/articles", {}, env())).json()).toMatchObject([
      { id, version: 1 },
    ]);
    expect(await (await app.request("/api/articles?format=all", {}, env())).json()).toMatchObject([
      { id, version: 2 },
    ]);
  });

  it("posts, revises and discovers an ordinary article without returning the paid paragraph", async () => {
    const free = "I tested the payment with Privy.";
    const paid = "Select the payment connector in the configuration.";
    const paper = {
      title: "AgentCore payments",
      priceAtomic: "50000",
      markdown: free + "\n" + paid,
      publicPreview: { topics: ["Privy"], excerpt: free },
    };
    const { id } = await created("author-u1", paper);
    expect(await (await call("GET", `/api/me/articles/${id}`, "author-u1")).json()).toMatchObject(
      paper,
    );
    const revision = await call("PUT", `/api/articles/${id}`, "author-u1", {
      ...paper,
      priceAtomic: "30000",
    });
    expect(revision.status).toBe(201);
    await markSellable(db, id, 2, {
      topicId: "0.0.1",
      sequence: 1,
      consensusTimestamp: "1.000000001",
    });
    const get = async (path: string) => (await app.request(path, {}, env())).json();
    expect(await get("/api/articles")).toEqual([]);
    const list = await get("/api/articles?format=all&q=Privy");
    expect(list).toMatchObject([
      { id, version: 2, priceAtomic: "30000", publicPreview: paper.publicPreview },
    ]);
    expect(JSON.stringify(list)).not.toContain(paid);
    expect(
      await (
        await call("GET", `/api/articles/${id}/versions/2/publication`, "operator-fixture")
      ).json(),
    ).toMatchObject({ id, version: 2, state: "sellable" });
    expect(await get(`/api/articles/${id}/versions/2`)).toEqual((list as unknown[])[0]);
    expect(
      (await call("GET", `/api/articles/${id}/versions/2/publication`, "author-u1")).status,
    ).toBe(403);
  });
});
