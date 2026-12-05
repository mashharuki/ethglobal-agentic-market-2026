import { describe, expect, it } from "vitest";
import { normalizeFacts } from "../../../apps/buyer-mcp/src/decision/facts";
import { decide } from "../../../apps/buyer-mcp/src/decision/rules";
import type { LocalFacts, Preview } from "../../../packages/shared/src/index";

// The demo article (docs/demo/articles/article-1): a runtime NoPermission on
// cancelTimeLockExecution, SDK @bloxchain/sdk 2.0.2, build-time failures excluded.
const article1: Preview = {
  id: "article-1-cancel-nopermission",
  version: 1,
  title: "所有者なのに、cancelTimeLockExecution が NoPermission で止まる",
  sellerEnsName: "author.fixture-fetchdog.eth",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Ethereum Sepolia。Bloxchain の BasicAccount",
    operation:
      "持ち主（OWNER_ROLE）による `GuardController.cancelTimeLockExecution(txId)`。保留中の依頼の実行先は ENSv2 の PermissionedResolver の `setText(bytes,string,string)`（セレクタ `0xc7279f88`）",
    evidenceKinds: ["実行前の試算の失敗理由", "権限を直した後に成功した Sepolia の取引"],
    exclusions: [
      "ビルド・コンパイル・型検査の段階で失敗するケース（この記事は実行時の失敗だけを確かめている）",
      "別の SDK の版、別のチェーン",
    ],
  },
  priceAtomic: "10000",
  bodySha256: "a".repeat(64),
  hcs: { topicId: "0.0.1002", sequence: 1 },
};

// Same SDK and version, but a different operation: approveTimeLockExecution before the wait.
const article2: Preview = {
  ...article1,
  id: "article-2-approve-beforereleasetime",
  conditions: {
    ...article1.conditions,
    operation: "時間待ちの前の `approveTimeLockExecution(txId)`",
    exclusions: ["ビルド・コンパイル・型検査の段階で失敗するケース"],
  },
};

const runtimeFacts: LocalFacts = {
  errorKind: "runtime",
  method: "cancelTimeLockExecution",
  argumentShape: "bigint",
  errorName: "NoPermission",
  sdk: "@bloxchain/sdk",
  sdkVersion: "2.0.2",
};

const BUDGET = "10000";

// The permission entries attached in the demo inputs (docs/demo/inputs/input-a, input-b): function
// names only. Input B is input A without the entry for the call's execution target, setText.
const INPUT_A = ["setText", "approveTimeLockExecution", "cancelTimeLockExecution"];
const INPUT_B = ["approveTimeLockExecution", "cancelTimeLockExecution"];

describe("decide (deterministic rules, FR-012 / SC-002)", () => {
  it("buys for the runtime error and gives a purchase reason and the price", () => {
    const decision = decide({ facts: runtimeFacts, preview: article1, budgetAtomic: BUDGET });
    expect(decision.outcome).toBe("buy");
    expect(decision.priceAtomic).toBe("10000");
    expect(decision.purchaseReason).toContain("cancelTimeLockExecution");
    expect(decision.reasons.map((r) => r.field)).toEqual([
      "sdk",
      "sdkVersion",
      "errorKind",
      "operation",
      "attachedPermissionInfo",
      "budget",
    ]);
    expect(decision.reasons.every((r) => r.result === "match" || r.result === "unknown")).toBe(
      true,
    );
  });

  it("skips a build error because the article excludes build-time failures", () => {
    const decision = decide({
      facts: { ...runtimeFacts, errorKind: "build", errorName: undefined },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(decision.outcome).toBe("skip");
    expect(decision.reasons).toContainEqual({ field: "errorKind", result: "excluded" });
    expect(decision.purchaseReason).toBeUndefined();
  });

  it("skips when the failing method is not the one the article covers", () => {
    const decision = decide({ facts: runtimeFacts, preview: article2, budgetAtomic: BUDGET });
    expect(decision.outcome).toBe("skip");
    expect(decision.reasons).toContainEqual({ field: "operation", result: "mismatch" });
  });

  it("skips when the SDK or its version differs", () => {
    const otherSdk = decide({
      facts: { ...runtimeFacts, sdk: "viem" },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(otherSdk.outcome).toBe("skip");
    expect(otherSdk.reasons).toContainEqual({ field: "sdk", result: "mismatch" });
    const otherVersion = decide({
      facts: { ...runtimeFacts, sdkVersion: "1.0.0" },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(otherVersion.outcome).toBe("skip");
    expect(otherVersion.reasons).toContainEqual({ field: "sdkVersion", result: "mismatch" });
  });

  it("input A (the entry for the article's execution target is attached) answers for free", () => {
    const decision = decide({
      facts: { ...runtimeFacts, attachedPermissionFunctions: INPUT_A },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(decision.outcome).toBe("answer_free");
    expect(decision.priceAtomic).toBeUndefined();
  });

  it("input B (permission info attached but the target entry is missing) asks exactly one question", () => {
    const decision = decide({
      facts: { ...runtimeFacts, attachedPermissionFunctions: INPUT_B },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(decision.outcome).toBe("ask_one");
    expect(decision.question).toBeTypeOf("string");
    expect(decision.question?.split("？").length).toBe(2); // one question mark only
    expect(decision.unknowns?.length).toBeGreaterThan(0);
    // Not decided as "no permission": the missing entry is unknown, not a mismatch.
    expect(decision.reasons).toContainEqual({
      field: "attachedPermissionInfo",
      result: "unknown",
    });
  });

  it("does not mistake the called method's own entry for the execution target", () => {
    const decision = decide({
      facts: { ...runtimeFacts, attachedPermissionFunctions: ["cancelTimeLockExecution"] },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(decision.outcome).toBe("ask_one");
  });

  it("gives the same result whatever the order, case or repetition of the attached names", () => {
    const messy = decide({
      facts: {
        ...runtimeFacts,
        attachedPermissionFunctions: [
          " CANCELTIMELOCKEXECUTION",
          "settext",
          "settext",
          "approveTimeLockExecution",
        ],
      },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(messy.outcome).toBe("answer_free");
  });

  it("asks when the kind of error is unknown, and never buys", () => {
    const decision = decide({
      facts: { ...runtimeFacts, errorKind: "unknown" },
      preview: article1,
      budgetAtomic: BUDGET,
    });
    expect(decision.outcome).toBe("ask_one");
    expect(decision.question).toBeTypeOf("string");
  });

  it("skips instead of buying when the budget is below the price", () => {
    const decision = decide({ facts: runtimeFacts, preview: article1, budgetAtomic: "9999" });
    expect(decision.outcome).toBe("skip");
    expect(decision.reasons).toContainEqual({ field: "budget", result: "mismatch" });
  });

  it("gives the same outcome and reasons five times in a row", () => {
    const first = JSON.stringify(
      decide({ facts: runtimeFacts, preview: article1, budgetAtomic: BUDGET }),
    );
    for (let i = 0; i < 4; i += 1) {
      expect(
        JSON.stringify(decide({ facts: runtimeFacts, preview: article1, budgetAtomic: BUDGET })),
      ).toBe(first);
    }
  });

  it("does not depend on case or spacing in the extracted facts", () => {
    const messy = normalizeFacts({
      ...runtimeFacts,
      method: "  CancelTimeLockExecution ",
      errorName: " nopermission",
      sdk: " @Bloxchain/SDK ",
      sdkVersion: " 2.0.2 ",
    });
    const clean = normalizeFacts(runtimeFacts);
    expect(decide({ facts: messy, preview: article1, budgetAtomic: BUDGET })).toEqual(
      decide({ facts: clean, preview: article1, budgetAtomic: BUDGET }),
    );
  });
});

describe("normalizeFacts (FR-012)", () => {
  it("lowercases and trims names, and reduces the argument shape to type names", () => {
    const facts = normalizeFacts({
      errorKind: "runtime",
      method: " CancelTimeLockExecution ",
      argumentShape: "(txId: uint256, options:  Options)",
      errorName: "NoPermission ",
      sdk: "@Bloxchain/sdk",
      sdkVersion: "2.0.2",
    });
    expect(facts.method).toBe("canceltimelockexecution");
    expect(facts.errorName).toBe("nopermission");
    expect(facts.sdk).toBe("@bloxchain/sdk");
    expect(facts.argumentShape).toBe("bigint,options");
  });

  it("sorts and de-duplicates the attached permission function names", () => {
    const facts = normalizeFacts({
      errorKind: "runtime",
      sdk: "s",
      sdkVersion: "1",
      attachedPermissionFunctions: ["SetText ", "approve", "settext"],
    });
    expect(facts.attachedPermissionFunctions).toEqual(["approve", "settext"]);
  });

  it("keeps the same shape whether the types are given with or without names", () => {
    const named = normalizeFacts({
      errorKind: "runtime",
      argumentShape: "txId: bigint",
      sdk: "s",
      sdkVersion: "1",
    });
    const bare = normalizeFacts({
      errorKind: "runtime",
      argumentShape: "BigInt",
      sdk: "s",
      sdkVersion: "1",
    });
    expect(named.argumentShape).toBe(bare.argumentShape);
  });

  it("rejects facts that are not in the agreed shape", () => {
    expect(() => normalizeFacts({ errorKind: "weird", sdk: "s", sdkVersion: "1" })).toThrow();
    expect(() => normalizeFacts({ errorKind: "runtime", sdk: "s" })).toThrow();
  });
});
