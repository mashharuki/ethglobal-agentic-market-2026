import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertVersion, markSellable } from "../../apps/api/src/storage/d1";
import { putBody } from "../../apps/api/src/storage/r2";
import { createApp } from "../../apps/api/src/worker";
import { createApiClient } from "../../apps/buyer-mcp/src/api/client";
import { createSpendLedger } from "../../apps/buyer-mcp/src/ledger/spend";
import { assessArticle } from "../../apps/buyer-mcp/src/tools/assess";
import { type BuyDeps, buyArticle } from "../../apps/buyer-mcp/src/tools/buy";
import { createMirrorClient, type LocalFacts } from "../../packages/shared/src/index";
import { createFakeD1, createFakeR2 } from "../unit/api/d1-fake";
import { createStubFacilitator, type StubFacilitator } from "./stub-facilitator";

// US2: when the decision is not "buy", nothing is signed, nothing is spent, no order is created and
// the facilitator is never called (FR-007, FR-010, FR-011; SC-001, SC-002). The agent is driven the
// way docs/demo/buyer-prompt.md tells it to work: assess first, buy only on "buy".

const ARTICLE = "article-1-cancel-nopermission";
const BUDGET = "10000";

let db: D1Database;
let facilitator: StubFacilitator;
let app: ReturnType<typeof createApp>;
let spendLines: string[];
let signCalls: number;
let apiCalls: string[];

const env = () =>
  ({
    DB: db,
    BODIES: createFakeR2(),
    ALLOWED_ORIGINS: "",
    FACILITATOR_URL: facilitator.baseUrl,
    PAYMENT_ASSET: "0.0.429274",
    HEDERA_MIRROR_NODE_URL: "http://mirror.stub",
  }) as unknown as CloudflareBindings;

const route: typeof fetch = async (input, init) => {
  const request = new Request(
    typeof input === "string" || input instanceof URL ? input : input.url,
    init,
  );
  const url = new URL(request.url);
  if (url.origin === "http://api.stub") {
    apiCalls.push(`${request.method} ${url.pathname}`);
    return app.request(url.pathname + url.search, { headers: request.headers }, env());
  }
  return facilitator.fetch(input, init);
};

const ledger = () =>
  createSpendLedger({
    read: async () => spendLines.join("\n"),
    append: async (line) => {
      spendLines.push(line);
    },
  });

const api = () => createApiClient("http://api.stub", route);

// The three situations of S2 and S3 (docs/demo/articles/inputs and build-error).
const base: LocalFacts = {
  errorKind: "runtime",
  method: "cancelTimeLockExecution",
  argumentShape: "bigint",
  errorName: "NoPermission",
  sdk: "@bloxchain/sdk",
  sdkVersion: "2.0.2",
};
const SITUATIONS = {
  buildError: {
    ...base,
    errorKind: "build",
    argumentShape: "number",
    errorName: undefined,
  } satisfies LocalFacts,
  inputB: {
    ...base,
    attachedPermissionFunctions: ["approveTimeLockExecution", "cancelTimeLockExecution"],
  } satisfies LocalFacts,
  inputA: {
    ...base,
    attachedPermissionFunctions: ["setText", "approveTimeLockExecution", "cancelTimeLockExecution"],
  } satisfies LocalFacts,
};

/** What Claude Code does with the buyer prompt: assess, and buy only when told to. */
async function agent(facts: LocalFacts) {
  const decision = await assessArticle(
    {
      getPreview: (id, version) => api().getPreview(id, version),
      remainingBudgetAtomic: (b) => ledger().remaining(b),
    },
    { facts, articleId: ARTICLE, version: 1, budgetAtomic: BUDGET },
  );
  if (decision.outcome === "buy") {
    const deps: BuyDeps = {
      api: api(),
      mirror: createMirrorClient("http://mirror.stub", route),
      buyerAccountId: "0.0.5005",
      resolveSeller: async () => ({ kind: "incomplete", missing: ["not needed in this test"] }),
      checkSigner: async () => ({ ok: true }),
      signPayment: async () => {
        signCalls += 1;
        throw new Error("must not be signed");
      },
      encodeSignature: () => ({}),
      decodePaymentRequired: () => {
        throw new Error("unused");
      },
      ledger: ledger(),
      now: () => new Date(),
    };
    await buyArticle(deps, { articleId: ARTICLE, version: 1, maxAmountAtomic: BUDGET });
  }
  return decision;
}

beforeEach(async () => {
  db = createFakeD1();
  facilitator = createStubFacilitator();
  app = createApp();
  spendLines = [];
  signCalls = 0;
  apiCalls = [];
  vi.stubGlobal("fetch", route);
  const bucket = createFakeR2();
  await db
    .prepare("INSERT INTO authors VALUES ('u1', 'alice.fetchdog.eth', '0.0.11723619', 1, NULL)")
    .run();
  await db.prepare("INSERT INTO articles VALUES (?1, 'u1', 'published')").bind(ARTICLE).run();
  const stored = await putBody(bucket, ARTICLE, 1, "# body\n");
  await insertVersion(db, {
    articleId: ARTICLE,
    version: 1,
    title: "t",
    previewJson: JSON.stringify({
      sdk: "@bloxchain/sdk",
      sdkVersion: "2.0.2",
      environment: "Sepolia",
      operation:
        "持ち主（OWNER_ROLE）による `GuardController.cancelTimeLockExecution(txId)`。保留中の依頼の実行先は ENSv2 の PermissionedResolver の `setText(bytes,string,string)`（セレクタ `0xc7279f88`）",
      evidenceKinds: ["試算の失敗理由"],
      exclusions: ["ビルド・コンパイル・型検査の段階で失敗するケース"],
    }),
    priceAtomic: "10000",
    bodySha256: stored.sha256,
    bodyR2Key: stored.key,
  });
  await markSellable(db, ARTICLE, 1, {
    topicId: "0.0.1",
    sequence: 1,
    consensusTimestamp: "1.000000001",
  });
});

const nothingHappened = async () => {
  expect(signCalls).toBe(0);
  expect(spendLines).toHaveLength(0);
  expect(facilitator.calls).toEqual({ verify: 0, settle: 0, supported: 0 });
  expect((await db.prepare("SELECT COUNT(*) AS n FROM orders").first<{ n: number }>())?.n).toBe(0);
  expect(apiCalls.some((call) => call.includes("/content"))).toBe(false);
};

describe("routes that do not buy (S2, S3)", () => {
  it("skips a build error: the reason names the exclusion, and nothing is signed or spent", async () => {
    const decision = await agent(SITUATIONS.buildError);
    expect(decision.outcome).toBe("skip");
    expect(decision.reasons).toContainEqual({ field: "errorKind", result: "excluded" });
    await nothingHappened();
  });

  it("asks exactly one question when the permission entry is missing (input B), and spends nothing", async () => {
    const decision = await agent(SITUATIONS.inputB);
    expect(decision.outcome).toBe("ask_one");
    expect(decision.question?.split("？").length).toBe(2);
    await nothingHappened();
  });

  it("answers for free when the attachment already holds what the body would confirm (input A)", async () => {
    const decision = await agent(SITUATIONS.inputA);
    expect(decision.outcome).toBe("answer_free");
    await nothingHappened();
  });

  it("gives the same result five times in a row for every situation (SC-002)", async () => {
    for (const facts of Object.values(SITUATIONS)) {
      const first = JSON.stringify(await agent(facts));
      for (let i = 0; i < 4; i += 1) expect(JSON.stringify(await agent(facts))).toBe(first);
    }
    await nothingHappened();
  });

  it("still goes to buy for the runtime error (the control case), and only then touches the facilitator path", async () => {
    const decision = await agent(base);
    expect(decision.outcome).toBe("buy");
    // the buy attempt stops at the unresolved seller, before any signature
    expect(signCalls).toBe(0);
    expect(spendLines).toHaveLength(0);
  });
});
