import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { createApiClient } from "../../apps/buyer-mcp/src/api/client";
import { createSpendLedger } from "../../apps/buyer-mcp/src/ledger/spend";
import { type BuyDeps, buyArticle } from "../../apps/buyer-mcp/src/tools/buy";
import {
  createMirrorClient,
  encodeVersionRecord,
  type SellerResolution,
  verifyPurchase,
} from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2 } from "../unit/api/d1-fake";
import { createStubFacilitator, type StubFacilitator } from "./stub-facilitator";

// The buyer's whole purchase against the real API app: name -> quote -> preflight -> sign -> pay
// -> citation check -> spend record. Signing is a counter, so "zero signatures" is observable.

const ARTICLE = "article-1";
const BUYER = "0.0.5005";
const PAY_TO = "0.0.1001";
const ASSET = "0.0.429274";
const QUOTE_LINE =
  "権限の追加は上書きではない。同じ関数を足しても権限は変わらず、取引は成功に見える。";
const BODY = `# 記事\n\n### 引用できる一行\n\n> ${QUOTE_LINE}\n\n### 他\n\n本文\n`;

let facilitator: StubFacilitator;
let associated: Record<string, boolean>;
let hcsOverride: string | null;
let app: ReturnType<typeof createApp>;
let db: D1Database;
let bodySha: string;
let spendLines: string[];
let signCalls: number;
let resolution: SellerResolution;

const env = () =>
  ({
    DB: db,
    BODIES: createdBucket,
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: facilitator.baseUrl,
    PAYMENT_ASSET: ASSET,
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
  }) as unknown as CloudflareBindings;
let createdBucket: R2Bucket;

const route: typeof fetch = async (input, init) => {
  const request = new Request(
    typeof input === "string" || input instanceof URL ? input : input.url,
    init,
  );
  const url = new URL(request.url);
  if (url.origin === "http://mirror.stub") {
    const tokens = /^\/api\/v1\/accounts\/([\d.]+)\/tokens$/.exec(url.pathname);
    if (tokens) {
      return Response.json({ tokens: associated[tokens[1] ?? ""] ? [{ token_id: ASSET }] : [] });
    }
    if (url.pathname.startsWith("/api/v1/accounts/")) {
      return Response.json({
        account: url.pathname.split("/").pop(),
        key: { _type: "ECDSA_SECP256K1", key: `02${"ab".repeat(32)}` },
      });
    }
    if (url.pathname === "/api/v1/topics/0.0.1002/messages/1") {
      return Response.json({
        message: btoa(
          hcsOverride ??
            encodeVersionRecord({ articleId: ARTICLE, version: 1, bodySha256: bodySha }),
        ),
        consensus_timestamp: "1796400000.000000001",
        sequence_number: 1,
        topic_id: "0.0.1002",
      });
    }
    return new Response("{}", { status: 404 });
  }
  if (url.origin === "http://api.stub") {
    return app.request(url.pathname + url.search, { headers: request.headers }, env());
  }
  return facilitator.fetch(input, init);
};

const header = (value: string | null) => JSON.parse(atob(value ?? ""));

let nonce = 0;
const deps = (over: Partial<BuyDeps> = {}): BuyDeps => ({
  api: createApiClient("http://api.stub", route),
  mirror: createMirrorClient("http://mirror.stub", route),
  buyerAccountId: BUYER,
  resolveSeller: async () => ({ kind: "resolved", resolution }),
  checkSigner: async () => ({ ok: true }),
  signPayment: async (required) => {
    signCalls += 1;
    return {
      x402Version: 2,
      accepted: required.accepts[0] as never,
      payload: { payer: BUYER, nonce: ++nonce },
    };
  },
  encodeSignature: (payload) => ({ "PAYMENT-SIGNATURE": btoa(JSON.stringify(payload)) }),
  decodePaymentRequired: (response) => header(response.headers.get("PAYMENT-REQUIRED")),
  ledger: createSpendLedger({
    read: async () => spendLines.join("\n"),
    append: async (line) => {
      spendLines.push(line);
    },
  }),
  now: () => new Date("2026-12-05T10:00:00.000Z"),
  ...over,
});

beforeEach(async () => {
  db = createFakeD1();
  createdBucket = createFakeR2();
  facilitator = createStubFacilitator();
  app = createApp();
  associated = { [BUYER]: true, [PAY_TO]: true };
  hcsOverride = null;
  spendLines = [];
  signCalls = 0;
  resolution = {
    ensName: "alice.fetchdog.example.eth",
    mcpEndpoint: "https://seller.example/mcp",
    payTo: { evmAddress: "0x326e3F24542507f2B8dc251dC7Da529C0C2B5972", hederaAccountId: PAY_TO },
    paymentPreference: { chainId: 296, asset: "0x0000000000000000000000000000000000068cDa" },
    identity: {
      registry: "0x00010000020128147",
      agentId: "234",
      ensToRegistry: true,
      registryToEns: true,
      walletMatchesPayTo: true,
    },
  };
  vi.stubGlobal("fetch", route);
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.example.eth', ?1, 1, NULL)")
    .bind(PAY_TO)
    .run();
  await db.prepare("INSERT INTO articles VALUES (?1, 'u1', 'published')").bind(ARTICLE).run();
  const stored = await putBody(createdBucket, ARTICLE, 1, BODY);
  bodySha = stored.sha256;
  await insertVersion(db, {
    articleId: ARTICLE,
    version: 1,
    title: "所有者なのに NoPermission",
    previewJson: JSON.stringify({
      sdk: "@bloxchain/sdk",
      sdkVersion: "2.0.2",
      environment: "Ethereum Sepolia",
      operation: "cancelTimeLockExecution(txId)",
      evidenceKinds: ["試算の失敗理由"],
      exclusions: ["ビルドの失敗"],
    }),
    priceAtomic: "10000",
    bodySha256: stored.sha256,
    bodyR2Key: stored.key,
  });
  await markSellable(db, ARTICLE, 1, {
    topicId: "0.0.1002",
    sequence: 1,
    consensusTimestamp: "1796400000.000000001",
  });
});
afterEach(() => vi.unstubAllGlobals());

const buy = (over: Partial<BuyDeps> = {}, max = "10000") =>
  buyArticle(deps(over), { articleId: ARTICLE, version: 1, maxAmountAtomic: max });

describe("buyArticle", () => {
  it("pays once, returns the body with a verified citation, and records the spend", async () => {
    const result = await buy();
    expect("stopped" in result).toBe(false);
    if ("stopped" in result) return;
    expect(result.markdown).toBe(BODY);
    expect(result.citation).toEqual({ quote: QUOTE_LINE, verified: true });
    expect(facilitator.settlements).toHaveLength(1);
    expect(facilitator.settlements[0]).toMatchObject({ payTo: PAY_TO, amount: "10000" });
    expect(signCalls).toBe(1);
    expect(spendLines).toHaveLength(1);
    expect(JSON.parse(spendLines[0] ?? "{}")).toMatchObject({
      amountAtomic: "10000",
      articleId: ARTICLE,
    });
  });

  it("stops with zero signatures on a stale payee (the ENS-resolved account is not the 402 payee)", async () => {
    resolution = { ...resolution, payTo: { ...resolution.payTo, hederaAccountId: "0.0.10091279" } };
    const result = await buy();
    expect(result).toMatchObject({ stopped: true, checks: [{ check: "wallet" }] });
    expect(signCalls).toBe(0);
    expect(facilitator.calls.settle).toBe(0);
    expect(spendLines).toHaveLength(0);
  });

  it("stops with zero signatures when identity is not linked both ways", async () => {
    resolution = { ...resolution, identity: { ...resolution.identity, registryToEns: false } };
    expect(await buy()).toMatchObject({ stopped: true });
    expect(signCalls).toBe(0);
  });

  it("stops when the seller's ENS records are incomplete, naming them", async () => {
    const result = await buy({
      resolveSeller: async () => ({ kind: "incomplete", missing: ["payment-preference"] }),
    });
    expect(result).toMatchObject({ stopped: true });
    expect("reason" in result && result.reason).toContain("payment-preference");
    expect(signCalls).toBe(0);
  });

  it("stops when the buyer's budget is below the price", async () => {
    expect(await buy({}, "9999")).toMatchObject({ stopped: true, checks: [{ check: "budget" }] });
    expect(signCalls).toBe(0);
  });

  it("stops before signing when the buyer's key type is not supported", async () => {
    const result = await buy({
      checkSigner: async () => ({ ok: false, reason: "unsupported_key_type" }),
    });
    expect(result).toMatchObject({ stopped: true });
    expect(signCalls).toBe(0);
  });

  it("stops before signing when the payee has not associated the asset", async () => {
    associated[PAY_TO] = false;
    expect(await buy()).toMatchObject({ stopped: true, checks: [{ check: "payee_association" }] });
    expect(signCalls).toBe(0);
  });

  it("reports a citation as not verified when the HCS record disagrees with the body", async () => {
    hcsOverride = encodeVersionRecord({
      articleId: ARTICLE,
      version: 1,
      bodySha256: "b".repeat(64),
    });
    const result = await buy();
    expect("stopped" in result).toBe(false);
    if (!("stopped" in result))
      expect(result.citation).toMatchObject({ verified: false, reason: "hcs_record_mismatch" });
  });

  it("spends nothing and says why when the facilitator is down", async () => {
    // warm the API's facilitator knowledge, then take it down
    await app.request(
      `/api/articles/${ARTICLE}/versions/1/content`,
      { headers: { "X-Buyer-Account": "0.0.9999" } },
      env(),
    );
    facilitator.mode = "down";
    const result = await buy();
    expect(result).toMatchObject({ stopped: true });
    expect(spendLines).toHaveLength(0);
    expect(facilitator.settlements).toHaveLength(0);
  });

  it("does not buy twice for the same version: a second purchase is refused by the API", async () => {
    await buy();
    const again = await buy();
    expect(again).toMatchObject({ stopped: true });
    // It says why, and what to do: this account already holds the version, so fetch it again.
    expect((again as { reason: string }).reason).toMatch(/already bought/);
    expect((again as { reason: string }).reason).toMatch(/redeem_article/);
    expect(facilitator.settlements).toHaveLength(1);
  });
});

it("buys an ordinary Markdown version and verifies a reader-selected line from it", async () => {
  const free = "I used the payment provider from Claude Code.";
  const paid = "Create the payment session before calling the endpoint.";
  const body = [free, paid].join("\n\n");
  const version = 2;
  const stored = await putBody(createdBucket, ARTICLE, version, body);
  hcsOverride = encodeVersionRecord({ articleId: ARTICLE, version, bodySha256: stored.sha256 });
  await insertVersion(db, {
    articleId: ARTICLE,
    version,
    title: "Reader example",
    previewJson: JSON.stringify({ topics: ["payments"], excerpt: free }),
    priceAtomic: "10000",
    bodySha256: stored.sha256,
    bodyR2Key: stored.key,
  });
  await markSellable(db, ARTICLE, version, {
    topicId: "0.0.1002",
    sequence: 1,
    consensusTimestamp: "1.000000001",
  });
  const buyer = deps();
  const result = await buyArticle(buyer, { articleId: ARTICLE, version, maxAmountAtomic: "10000" });
  if ("stopped" in result) throw Error(result.reason);
  expect(signCalls).toBe(1);
  expect(facilitator.settlements).toHaveLength(1);
  expect(result.citation.reason).toBe("no_quotable_line");
  expect(result.previewSha256).toBe(stored.sha256);
  expect(
    await verifyPurchase(
      buyer.mirror,
      { ...result, markdown: "different content" },
      result.previewSha256,
    ),
  ).toMatchObject({ verified: false, reason: "hash_mismatch" });
  expect(await verifyPurchase(buyer.mirror, result, result.previewSha256, paid)).toEqual({
    quote: paid,
    verified: true,
  });
  expect(
    (await verifyPurchase(buyer.mirror, result, stored.sha256, "An invented technical instruction"))
      .verified,
  ).toBe(false);
});
