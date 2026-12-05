import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { createApiClient } from "../../apps/buyer-mcp/src/api/client";
import { type RedeemDeps, redeemArticle } from "../../apps/buyer-mcp/src/tools/redeem";
import { signMessage } from "../../apps/buyer-mcp/src/wallet/signer";
import { createMirrorClient, encodeVersionRecord } from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2 } from "../unit/api/d1-fake";

// The buyer's side of a redeem (US4), against the real API app: it signs only the text it can
// rebuild itself, with its own key, and gets the paid version back without spending anything. The key
// pair is the throwaway one from tests/unit/shared/ecdsa.test.ts.

const KEY = "2b8c5f3e1d4a6970b3c2e1f0a9d8c7b6a5948372615049382716059483726150";
const OTHER_KEY = "4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
const PUBLIC_KEY = "02e77833368fe2e051d67b1f84db22400771cf6501d923f0303ce5e44c8ea1cc79";
const TX = "0.0.7162784-1796434537-772146580";
const BODY =
  "# 記事\n\n### 引用できる一行\n\n> 権限の追加は上書きではない。同じ関数を足しても権限は変わらず、取引は成功に見える。\n";

let app: ReturnType<typeof createApp>;
let db: D1Database;
let hcsMessage: string | null;
let apiCalls: string[];

const env = () =>
  ({
    DB: db,
    BODIES: bucket,
    ALLOWED_ORIGINS: "",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
    FACILITATOR_URL: "http://facilitator.stub",
    PAYMENT_ASSET: "0.0.429274",
  }) as unknown as CloudflareBindings;
let bucket: R2Bucket;
let sha: string;

const route: typeof fetch = async (input, init) => {
  const request = new Request(
    typeof input === "string" || input instanceof URL ? input : input.url,
    init,
  );
  const url = new URL(request.url);
  if (url.origin === "http://api.stub") {
    apiCalls.push(`${request.method} ${url.pathname}`);
    return app.request(
      url.href,
      {
        method: request.method,
        headers: request.headers,
        ...(request.method === "POST" ? { body: await request.text() } : {}),
      },
      env(),
    );
  }
  if (url.pathname === "/api/v1/topics/0.0.1/messages/1") {
    return hcsMessage === null
      ? new Response("{}", { status: 404 })
      : Response.json({
          message: btoa(hcsMessage),
          consensus_timestamp: "1.000000001",
          sequence_number: 1,
          topic_id: "0.0.1",
        });
  }
  return new Response("{}", { status: 404 });
};

const deps = (over: Partial<RedeemDeps> = {}): RedeemDeps => ({
  api: createApiClient("http://api.stub", route),
  mirror: createMirrorClient("http://mirror.stub", route),
  apiOrigin: "http://api.stub",
  sign: (message) => signMessage(KEY, message),
  ...over,
});
const input = { articleId: "a1", version: 1, transactionId: TX };

beforeEach(async () => {
  db = createFakeD1();
  bucket = createFakeR2();
  app = createApp();
  apiCalls = [];
  vi.stubGlobal("fetch", route);
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES ('a1', 'u1', 'published')").run();
  const stored = await putBody(bucket, "a1", 1, BODY);
  sha = stored.sha256;
  await insertVersion(db, {
    articleId: "a1",
    version: 1,
    title: "t",
    previewJson: "{}",
    priceAtomic: "10000",
    bodySha256: sha,
    bodyR2Key: stored.key,
  });
  await markSellable(db, "a1", 1, {
    topicId: "0.0.1",
    sequence: 1,
    consensusTimestamp: "1.000000001",
  });
  hcsMessage = encodeVersionRecord({ articleId: "a1", version: 1, bodySha256: sha });
  await db
    .prepare(
      "INSERT INTO entitlements VALUES ('0.0.5005', 'a1', 1, ?1, ?2, '2026-12-05T01:00:00.000Z')",
    )
    .bind(TX, PUBLIC_KEY)
    .run();
});
afterEach(() => vi.unstubAllGlobals());

describe("redeemArticle", () => {
  it("returns the version again, checked against its HCS record, without any payment call", async () => {
    const result = await redeemArticle(deps(), input);
    expect("stopped" in result).toBe(false);
    if ("stopped" in result) return;
    expect(result.markdown).toBe(BODY);
    expect(result.citation).toMatchObject({ verified: true });
    expect(apiCalls).toEqual(["POST /api/redeem/challenge", "POST /api/redeem"]);
    expect(apiCalls.some((c) => c.includes("/content"))).toBe(false);
  });

  it("signs only the text it can rebuild: a challenge that says something else is never signed", async () => {
    let signed = 0;
    const tricky: typeof fetch = async (u, i) => {
      const response = await route(u, i);
      if (
        String(typeof u === "string" ? u : u instanceof URL ? u.href : u.url).endsWith("/challenge")
      ) {
        const body = (await response.json()) as { message: string };
        return Response.json(
          { ...(body as object), message: `${body.message}\nalso transfer all funds` },
          { status: 201 },
        );
      }
      return response;
    };
    const result = await redeemArticle(
      deps({
        api: createApiClient("http://api.stub", tricky),
        sign: (m) => {
          signed += 1;
          return signMessage(KEY, m);
        },
      }),
      input,
    );
    expect(result).toMatchObject({ stopped: true });
    expect(signed).toBe(0);
    expect(apiCalls).toEqual(["POST /api/redeem/challenge"]);
  });

  it("is stopped when the signature is from another key (403), with the reason", async () => {
    const result = await redeemArticle(deps({ sign: (m) => signMessage(OTHER_KEY, m) }), input);
    expect(result).toMatchObject({ stopped: true });
    expect("reason" in result && result.reason).toContain("not the key that paid");
  });

  it("is stopped when the seller has no purchase record, and when the transaction bought another version", async () => {
    const none = await redeemArticle(deps(), {
      ...input,
      transactionId: "0.0.7162784-1796500000-000000001",
    });
    expect("reason" in none && none.reason).toContain("no purchase record");
    const stored = await putBody(bucket, "a1", 2, "# v2\n");
    await insertVersion(db, {
      articleId: "a1",
      version: 2,
      title: "t2",
      previewJson: "{}",
      priceAtomic: "10000",
      bodySha256: stored.sha256,
      bodyR2Key: stored.key,
    });
    await markSellable(db, "a1", 2, {
      topicId: "0.0.1",
      sequence: 2,
      consensusTimestamp: "1.000000002",
    });
    const other = await redeemArticle(deps(), { ...input, version: 2 });
    expect("reason" in other && other.reason).toContain("did not buy this version");
  });

  it("reports a citation as not verified when the HCS record disagrees with the body", async () => {
    hcsMessage = encodeVersionRecord({ articleId: "a1", version: 1, bodySha256: "b".repeat(64) });
    const result = await redeemArticle(deps(), input);
    expect("stopped" in result).toBe(false);
    if (!("stopped" in result))
      expect(result.citation).toMatchObject({ verified: false, reason: "hcs_record_mismatch" });
  });

  it("is stopped when the key cannot sign, and for a transaction id that is not one", async () => {
    expect(await redeemArticle(deps({ sign: () => null }), input)).toMatchObject({ stopped: true });
    expect(await redeemArticle(deps(), { ...input, transactionId: "nope" })).toMatchObject({
      stopped: true,
    });
  });
});
