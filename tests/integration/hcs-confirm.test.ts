import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { encodeVersionRecord, sha256Hex } from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2, tamperR2 } from "../unit/api/d1-fake";

// A version is sellable only after its HCS record is read back from the Mirror Node and matches
// what is stored (FR-004, US3 AS2). The Mirror Node is a fake; D1 runs the real schema.

const TOPIC = "0.0.1002";
const BODY = "# 記事\n\n本文\n";
let db: D1Database;
let bucket: R2Bucket;
let messages: Map<number, { message: string; ts: string; payer?: string } | "down">;
let hash: string;

const env = (extra: Record<string, string> = {}) =>
  ({
    DB: db,
    BODIES: bucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
    HCS_TOPIC_ID: TOPIC,
    ...extra,
  }) as unknown as CloudflareBindings;

const app = createApp({
  verifyAuthor: async (token) =>
    token.startsWith("author-") ? { authorId: token.slice(7) } : null,
});

const record = (over: Partial<Parameters<typeof encodeVersionRecord>[0]> = {}) =>
  encodeVersionRecord({ articleId: "a1", version: 1, bodySha256: hash, ...over });

const confirm = (
  body: unknown = { topicId: TOPIC, sequence: 7 },
  token: string | null = "author-u1",
  extraEnv: Record<string, string> = {},
) =>
  app.request(
    "/api/articles/a1/versions/1/hcs",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    },
    env(extraEnv),
  );

const state = async () =>
  (await db.prepare("SELECT state, hcs_sequence FROM article_versions").first<{
    state: string;
    hcs_sequence: number | null;
  }>()) ?? { state: "none", hcs_sequence: null };

beforeEach(async () => {
  db = createFakeD1();
  bucket = createFakeR2();
  messages = new Map();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const match = /\/api\/v1\/topics\/([\d.]+)\/messages\/(\d+)$/.exec(url.pathname);
    const found = match ? messages.get(Number(match[2])) : undefined;
    if (found === "down") return new Response("{}", { status: 503 });
    if (!match || found === undefined || match[1] !== TOPIC)
      return new Response("{}", { status: 404 });
    return new Response(
      JSON.stringify({
        message: btoa(unescape(encodeURIComponent(found.message))),
        consensus_timestamp: found.ts,
        sequence_number: Number(match[2]),
        topic_id: TOPIC,
        payer_account_id: found.payer ?? "0.0.1001",
      }),
    );
  });
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.example.eth', '0.0.1001', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  const stored = await putBody(bucket, "a1", 1, BODY);
  hash = stored.sha256;
  await insertVersion(db, {
    articleId: "a1",
    version: 1,
    title: "t",
    previewJson: "{}",
    priceAtomic: "10000",
    bodySha256: hash,
    bodyR2Key: stored.key,
  });
  messages.set(7, { message: record(), ts: "1796400000.000000007" });
});

describe("confirming an HCS record (T056)", () => {
  it("makes the version sellable when the record on the Mirror Node matches", async () => {
    const response = await confirm();
    expect(response.status).toBe(200);
    expect(await state()).toEqual({ state: "sellable", hcs_sequence: 7 });
    const row = await db
      .prepare("SELECT hcs_consensus_timestamp AS ts FROM article_versions")
      .first<{ ts: string }>();
    expect(row?.ts).toBe("1796400000.000000007");
  });

  it("is safe to repeat", async () => {
    expect((await confirm()).status).toBe(200);
    expect((await confirm()).status).toBe(200);
    expect(await state()).toEqual({ state: "sellable", hcs_sequence: 7 });
  });

  it("does not make the version sellable when the recorded hash differs from the stored body (409)", async () => {
    messages.set(7, {
      message: record({ bodySha256: await sha256Hex("something else") }),
      ts: "1.000000001",
    });
    const response = await confirm();
    expect(response.status).toBe(409);
    expect(((await response.json()) as { reason: string }).reason).toBe("hash_mismatch");
    expect((await state()).state).toBe("stored");
  });

  it("does not make it sellable when the stored body was changed after the record was written", async () => {
    tamperR2(bucket, "bodies/a1/v1.md", "edited after the record");
    const response = await confirm();
    expect(response.status).toBe(409);
    expect(((await response.json()) as { reason: string }).reason).toBe("stored_body_mismatch");
    expect((await state()).state).toBe("stored");
  });

  it("rejects a record for another article or version, another topic, or a message that is not a record", async () => {
    messages.set(8, { message: record({ articleId: "other" }), ts: "1.000000001" });
    messages.set(9, { message: record({ version: 2 }), ts: "1.000000001" });
    messages.set(10, { message: "hello", ts: "1.000000001" });
    const reasons: string[] = [];
    for (const sequence of [8, 9, 10, 11]) {
      const response = await confirm({ topicId: TOPIC, sequence });
      expect(response.status).toBe(409);
      reasons.push(((await response.json()) as { reason: string }).reason);
    }
    expect(reasons).toEqual([
      "other_version",
      "other_version",
      "not_a_version_record",
      "message_not_found",
    ]);
    const wrongTopic = await confirm({ topicId: "0.0.9999", sequence: 7 });
    expect(wrongTopic.status).toBe(409);
    expect(((await wrongTopic.json()) as { reason: string }).reason).toBe("wrong_topic");
    expect((await state()).state).toBe("stored");
  });

  it("does not make it sellable when another account sent the record (409 not_author)", async () => {
    messages.set(7, { message: record(), ts: "1.000000001", payer: "0.0.2002" });
    const response = await confirm();
    expect(response.status).toBe(409);
    expect(((await response.json()) as { reason: string }).reason).toBe("not_author");
    expect((await state()).state).toBe("stored");
  });

  it("makes it sellable when the author's own account sent the record", async () => {
    messages.set(7, { message: record(), ts: "1.000000001", payer: "0.0.1001" });
    expect((await confirm()).status).toBe(200);
    expect((await state()).state).toBe("sellable");
  });

  it("answers 503 and changes nothing while the Mirror Node is down", async () => {
    messages.set(7, "down");
    expect((await confirm()).status).toBe(503);
    expect((await state()).state).toBe("stored");
  });

  it("needs an author, and only the owner of the article", async () => {
    expect((await confirm(undefined, null)).status).toBe(401);
    expect((await confirm(undefined, "someone-else")).status).toBe(401);
    expect((await confirm(undefined, "author-u2")).status).toBe(403);
    expect((await state()).state).toBe("stored");
  });

  it("validates the request and reports a version that does not exist", async () => {
    expect((await confirm({ topicId: "x", sequence: 0 })).status).toBe(400);
    const missing = await app.request(
      "/api/articles/a1/versions/5/hcs",
      {
        method: "POST",
        headers: { Authorization: "Bearer author-u1", "content-type": "application/json" },
        body: JSON.stringify({ topicId: TOPIC, sequence: 7 }),
      },
      env(),
    );
    expect(missing.status).toBe(404);
  });

  it("answers 503 until the HCS topic is configured", async () => {
    const unconfigured = await app.request(
      "/api/articles/a1/versions/1/hcs",
      {
        method: "POST",
        headers: { Authorization: "Bearer author-u1", "content-type": "application/json" },
        body: JSON.stringify({ topicId: TOPIC, sequence: 7 }),
      },
      { ...env(), HCS_TOPIC_ID: undefined } as unknown as CloudflareBindings,
    );
    expect(unconfigured.status).toBe(503);
  });
});

describe("operator token (until Privy lands in T054)", () => {
  const withToken = (
    token: string | null,
    extra: Record<string, string> = { OPERATOR_API_TOKEN: "op-secret-value" },
  ) => confirm(undefined, token, extra);

  it("lets the operator confirm any article's record, and still checks the record itself", async () => {
    expect((await withToken("op-secret-value")).status).toBe(200);
    expect((await state()).state).toBe("sellable");
  });

  it("accepts the operator's own record even though it was not paid by the author", async () => {
    messages.set(7, { message: record(), ts: "1.000000001", payer: "0.0.2002" });
    expect((await withToken("op-secret-value")).status).toBe(200);
    expect((await state()).state).toBe("sellable");
  });

  it("does not skip the hash check for the operator", async () => {
    messages.set(7, {
      message: record({ bodySha256: await sha256Hex("other") }),
      ts: "1.000000001",
    });
    expect((await withToken("op-secret-value")).status).toBe(409);
    expect((await state()).state).toBe("stored");
  });

  it("rejects a wrong token, and is disabled when no token is configured", async () => {
    expect((await withToken("op-secret-valuX")).status).toBe(401);
    expect((await withToken("op-secret-value", {})).status).toBe(401);
    expect((await withToken("")).status).toBe(401);
    expect((await state()).state).toBe("stored");
  });
});

describe("sellable only after confirmation (FR-004)", () => {
  it("does not sell a version whose record is not confirmed", async () => {
    const quote = await app.request(
      "/api/articles/a1/versions/1/content",
      { headers: { "X-Buyer-Account": "0.0.5005" } },
      env(),
    );
    expect(quote.status).toBe(404);
  });
});
