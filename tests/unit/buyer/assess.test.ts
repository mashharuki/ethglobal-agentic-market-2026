import { describe, expect, it } from "vitest";
import { assessArticle } from "../../../apps/buyer-mcp/src/tools/assess";
import type { LocalFacts, Preview } from "../../../packages/shared/src/index";

const preview: Preview = {
  id: "a1",
  version: 1,
  title: "t",
  sellerEnsName: "alice.fetchdog.example.eth",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: ["試算の失敗理由"],
    exclusions: ["ビルドの失敗"],
  },
  priceAtomic: "10000",
  bodySha256: "a".repeat(64),
  hcs: { topicId: "0.0.1002", sequence: 1 },
};
const facts: LocalFacts = {
  errorKind: "runtime",
  method: "cancelTimeLockExecution",
  sdk: "@bloxchain/sdk",
  sdkVersion: "2.0.2",
  attachedPermissionInfo: "not_applicable",
};
const deps = (remaining: bigint, available: Preview | null = preview) => ({
  getPreview: async () => available,
  remainingBudgetAtomic: async () => remaining,
});
const input = { facts, articleId: "a1", version: 1, budgetAtomic: "20000" };

describe("assessArticle", () => {
  it("returns a buy decision with the reason and the price before anything is signed", async () => {
    const decision = await assessArticle(deps(20000n), input);
    expect(decision).toMatchObject({ outcome: "buy", priceAtomic: "10000" });
    expect(decision.purchaseReason).toBeTypeOf("string");
    expect(decision.unknowns?.length).toBeGreaterThan(0);
  });

  it("uses what is left of the budget, not the total, so earlier spend counts", async () => {
    const decision = await assessArticle(deps(5000n), input);
    expect(decision.outcome).toBe("skip");
    expect(decision.reasons).toContainEqual({ field: "budget", result: "mismatch" });
  });

  it("skips an article version that is not for sale", async () => {
    expect((await assessArticle(deps(20000n, null), input)).outcome).toBe("skip");
  });

  it("skips a build error without spending", async () => {
    const decision = await assessArticle(deps(20000n), {
      ...input,
      facts: { ...facts, errorKind: "build" },
    });
    expect(decision.outcome).toBe("skip");
  });
});
