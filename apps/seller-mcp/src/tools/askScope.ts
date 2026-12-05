import type { ArticlePreview } from "@fetchdog/shared";

// `ask_scope`: the seller agent answers a question about what a version covers. It uses only the
// public verification conditions, names the fields behind the answer, and says "unverified" for
// everything else (FR-021). The paid body is not an input here, so it cannot leak. The rules are
// fixed: the same question gives the same answer. There is no model call.

export interface ScopeAnswer {
  answer: string;
  status: "verified" | "excluded" | "unverified";
  sourceFields: string[];
}

const BUILD_TIME = /ビルド|コンパイル|型検査|型チェック|build|compil|type-?check/i;
const ASKS_EXCLUSIONS = /対象外|範囲外|扱わない|カバーしない|not covered|exclusion|out of scope/i;
const ASKS_ENVIRONMENT = /環境|チェーン|ネットワーク|sepolia|mainnet|testnet|environment|chain/i;
const ASKS_BODY = /引用|変更前後|実際の引数|ログ|全部|本文|body|source code/i;
const VERSION = /\b\d+\.\d+\.\d+\b/g;

const identifiers = (text: string): Set<string> =>
  new Set((text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).map((token) => token.toLowerCase()));

const UNVERIFIED = (reason: string): ScopeAnswer => ({
  answer: `未検証です。${reason}`,
  status: "unverified",
  sourceFields: [],
});

export function answerScope(preview: ArticlePreview, question: string): ScopeAnswer {
  if ("publicPreview" in preview)
    return {
      status: "unverified",
      answer: preview.publicPreview.excerpt,
      sourceFields: ["publicPreview.excerpt"],
    };
  const { conditions } = preview;
  const asked = identifiers(question);

  // The paid body is only available after buying; a question for it is out of reach here.
  if (ASKS_BODY.test(question)) {
    return UNVERIFIED(
      "実際の引数・変更前後の設定・ログ・引用できる行は有料本文にあり、ここでは答えられません。",
    );
  }

  if (BUILD_TIME.test(question)) {
    const item = conditions.exclusions.find((e) => BUILD_TIME.test(e));
    if (item !== undefined) {
      return {
        answer: `対象外です。この記事の検証条件は「${item}」を対象外にしています。`,
        status: "excluded",
        sourceFields: ["exclusions"],
      };
    }
  }

  if (ASKS_EXCLUSIONS.test(question)) {
    return {
      answer: `この版の対象外：${conditions.exclusions.join(" / ")}。`,
      status: "verified",
      sourceFields: ["exclusions"],
    };
  }

  const operationIds = identifiers(conditions.operation);
  const mentionsOperation = [...asked].some((id) => id.length >= 6 && operationIds.has(id));
  if (mentionsOperation) {
    return {
      answer: `この版（${preview.version}）は ${conditions.operation} を対象に、${conditions.evidenceKinds.join("・")}を根拠に確かめています。`,
      status: "verified",
      sourceFields: ["operation", "evidenceKinds"],
    };
  }

  const mentionsSdk = question.toLowerCase().includes(conditions.sdk.toLowerCase());
  const versions = question.match(VERSION) ?? [];
  if (mentionsSdk || versions.length > 0) {
    if (versions.some((v) => v !== conditions.sdkVersion)) {
      return UNVERIFIED(
        `この版が確かめているのは ${conditions.sdk} ${conditions.sdkVersion} だけで、ほかの版は確かめていません。`,
      );
    }
    return {
      answer: `この版は ${conditions.sdk} ${conditions.sdkVersion} で確かめています。`,
      status: "verified",
      sourceFields: ["sdk", "sdkVersion"],
    };
  }

  if (ASKS_ENVIRONMENT.test(question)) {
    return {
      answer: `この版の環境：${conditions.environment}。それ以外の環境は確かめていません。`,
      status: "verified",
      sourceFields: ["environment"],
    };
  }

  return UNVERIFIED("公開された検証条件からは答えられません。");
}
