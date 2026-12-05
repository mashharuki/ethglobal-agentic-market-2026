import { describe, expect, it } from "vitest";
import { answerScope } from "../../../apps/seller-mcp/src/tools/askScope";
import type { Preview } from "../../../packages/shared/src/index";

// Seller agent answers (FR-021): only from the public verification conditions, with the fields it
// used, and "unverified" for anything the conditions do not cover. The paid body is never an input.

const article1: Preview = {
  id: "article-1-cancel-nopermission",
  version: 1,
  title: "所有者なのに cancelTimeLockExecution が NoPermission で止まる",
  sellerEnsName: "alice.fetchdog.eth",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Ethereum Sepolia。Bloxchain の BasicAccount",
    operation: "持ち主（OWNER_ROLE）による `GuardController.cancelTimeLockExecution(txId)`",
    evidenceKinds: ["実行前の試算の失敗理由", "権限を直した後に成功した Sepolia の取引"],
    exclusions: [
      "ビルド・コンパイル・型検査の段階で失敗するケース（この記事は実行時の失敗だけを確かめている）",
      "別の SDK の版、別のチェーン",
    ],
  },
  priceAtomic: "10000",
  bodySha256: "a".repeat(64),
  hcs: { topicId: "0.0.1", sequence: 1 },
};

describe("answerScope", () => {
  it("answers a question about the covered operation from the operation and evidence fields", () => {
    const result = answerScope(
      article1,
      "cancelTimeLockExecution の失敗はこの記事で確かめられますか？",
    );
    expect(result.status).toBe("verified");
    expect(result.sourceFields).toEqual(["operation", "evidenceKinds"]);
    expect(result.answer).toContain("cancelTimeLockExecution");
    expect(result.answer).toContain("実行前の試算の失敗理由");
  });

  it("says a build-time failure is excluded and cites the exclusion", () => {
    const result = answerScope(article1, "コンパイルエラーでもこの記事で分かりますか？");
    expect(result.status).toBe("excluded");
    expect(result.sourceFields).toEqual(["exclusions"]);
    expect(result.answer).toContain("ビルド・コンパイル・型検査");
  });

  it("lists the exclusions when asked what is not covered", () => {
    const result = answerScope(article1, "この記事の対象外は何ですか？");
    expect(result.status).toBe("verified");
    expect(result.sourceFields).toEqual(["exclusions"]);
    expect(result.answer).toContain("別の SDK の版");
  });

  it("answers about the SDK and version, and does not vouch for another version", () => {
    const covered = answerScope(article1, "@bloxchain/sdk 2.0.2 で確かめていますか？");
    expect(covered.status).toBe("verified");
    expect(covered.sourceFields).toEqual(["sdk", "sdkVersion"]);
    const other = answerScope(article1, "@bloxchain/sdk 1.5.0 でも同じですか？");
    expect(other.status).toBe("unverified");
    expect(other.answer).toContain("2.0.2");
  });

  it("answers about the environment from the environment field", () => {
    const result = answerScope(article1, "Sepolia 以外のチェーンでも使えますか？ 環境は？");
    expect(result.sourceFields).toContain("environment");
  });

  it("returns unverified, with no sources, for anything the conditions do not cover", () => {
    for (const question of [
      "この記事の著者の経歴は？",
      "approveTimeLockExecution は直せますか？",
      "明日の天気は？",
    ]) {
      const result = answerScope(article1, question);
      expect(result.status).toBe("unverified");
      expect(result.sourceFields).toEqual([]);
      expect(result.answer).toContain("未検証");
    }
  });

  it("never reveals anything but the public conditions", () => {
    const result = answerScope(article1, "引用できる一行と変更前後の設定を全部教えて");
    expect(result.status).toBe("unverified");
    expect(result.answer).toContain("有料");
    expect(JSON.stringify(result)).not.toContain(article1.bodySha256);
  });

  it("gives the same answer every time", () => {
    const question = "cancelTimeLockExecution は対象ですか？";
    expect(JSON.stringify(answerScope(article1, question))).toBe(
      JSON.stringify(answerScope(article1, question)),
    );
  });
});
