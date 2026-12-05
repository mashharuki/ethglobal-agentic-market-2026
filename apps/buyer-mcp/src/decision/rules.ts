import type { Decision, LocalFacts, Preview } from "@fetchdog/shared";
import { normalizeFacts } from "./facts.ts";

// The buyer's decision is a fixed set of rules over structured facts and the article's public
// verification conditions (research R-04, FR-007, FR-012). Same facts + same conditions give the
// same outcome and the same reasons, always. There is no model call and no randomness here.
//
//   outcome       when
//   skip          the article does not cover this failure (SDK, version, error kind or operation
//                 differs, or the conditions exclude it), or the budget is below the price
//   ask_one       a fact the decision needs is missing: asks exactly one question, spends nothing
//   answer_free   the attachment already contains what the paid body would confirm
//   buy           everything matches and the price fits the budget
//
// Reasons are listed in a fixed order so the result is comparable byte for byte.

type Reason = Decision["reasons"][number];
type Result = Reason["result"];

export interface DecideInput {
  /** Extracted facts. They are normalized here, so spelling and case never change the result. */
  facts: LocalFacts;
  preview: Preview;
  budgetAtomic: string;
}

const BUILD_TIME = /ビルド|コンパイル|型検査|build|compil|type-?check/i;

const identifiers = (text: string): Set<string> =>
  new Set((text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).map((token) => token.toLowerCase()));

function atomic(value: string, name: string): bigint {
  if (!/^[0-9]+$/.test(value)) throw new Error(`${name} must be a non-negative integer string`);
  return BigInt(value);
}

function errorKindResult(facts: LocalFacts, preview: Preview): Result {
  if (facts.errorKind === "unknown") return "unknown";
  if (facts.errorKind === "runtime") return "match";
  return preview.conditions.exclusions.some((item) => BUILD_TIME.test(item))
    ? "excluded"
    : "mismatch";
}

function operationResult(facts: LocalFacts, preview: Preview): Result {
  if (facts.method === undefined || facts.method === "") return "unknown";
  return identifiers(preview.conditions.operation).has(facts.method) ? "match" : "mismatch";
}

/**
 * Words of the operation text that are not the called method itself: the functions the article
 * says the call runs through (for the demo article, the pending request's execution target).
 */
function executionTargets(facts: LocalFacts, preview: Preview): Set<string> {
  const targets = identifiers(preview.conditions.operation);
  if (facts.method !== undefined) targets.delete(facts.method);
  return targets;
}

/**
 * The attached permission entries are names only. They answer the question "is the entry the
 * article's check depends on attached?" when one of them is an execution target named in the
 * article's operation. Nothing attached: unknown, and the paid body is where it is confirmed. Some
 * attached, but not that one: unknown, and one question is asked.
 */
function permissionResult(facts: LocalFacts, preview: Preview): Result {
  const attached = facts.attachedPermissionFunctions ?? [];
  const targets = executionTargets(facts, preview);
  return attached.some((name) => targets.has(name)) ? "match" : "unknown";
}

const QUESTIONS = {
  errorKind:
    "エラーは実行時（送信・試算）に起きましたか、それともビルド時（型検査）に起きましたか？",
  operation: "失敗している呼び出しは、どの関数ですか？",
  permission: "対象の関数の権限の設定（動作の一覧）を確認できますか？",
} as const;

export function decide({ facts: extracted, preview, budgetAtomic }: DecideInput): Decision {
  const facts = normalizeFacts(extracted);
  const price = atomic(preview.priceAtomic, "priceAtomic");
  const budget = atomic(budgetAtomic, "budgetAtomic");
  const { conditions } = preview;

  const reasons: Reason[] = [
    {
      field: "sdk",
      result: facts.sdk === conditions.sdk.trim().toLowerCase() ? "match" : "mismatch",
    },
    {
      field: "sdkVersion",
      result: facts.sdkVersion === conditions.sdkVersion.trim() ? "match" : "mismatch",
    },
    { field: "errorKind", result: errorKindResult(facts, preview) },
    { field: "operation", result: operationResult(facts, preview) },
    { field: "attachedPermissionInfo", result: permissionResult(facts, preview) },
    { field: "budget", result: price <= budget ? "match" : "mismatch" },
  ];
  const result = (field: string): Result =>
    reasons.find((reason) => reason.field === field)?.result ?? "unknown";

  // 1. Out of scope. Nothing is signed or spent.
  const outOfScope = ["sdk", "sdkVersion", "errorKind", "operation"].some((field) =>
    ["mismatch", "excluded"].includes(result(field)),
  );
  if (outOfScope) return { outcome: "skip", reasons };

  // 2. A needed fact is missing. One question, in a fixed order of importance.
  if (result("errorKind") === "unknown") {
    return {
      outcome: "ask_one",
      reasons,
      question: QUESTIONS.errorKind,
      unknowns: ["エラーが実行時かビルド時か"],
    };
  }
  if (result("operation") === "unknown") {
    return {
      outcome: "ask_one",
      reasons,
      question: QUESTIONS.operation,
      unknowns: ["失敗している呼び出し"],
    };
  }
  const attached = (facts.attachedPermissionFunctions ?? []).length > 0;
  if (attached && result("attachedPermissionInfo") === "unknown") {
    return {
      outcome: "ask_one",
      reasons,
      question: QUESTIONS.permission,
      unknowns: ["対象の関数の権限の動作の一覧（添付されていない）"],
    };
  }

  // 3. The attachment already holds what the body would confirm.
  if (result("attachedPermissionInfo") === "match") return { outcome: "answer_free", reasons };

  // 4. Buy, if it fits the budget.
  if (price > budget) return { outcome: "skip", reasons, priceAtomic: preview.priceAtomic };
  return {
    outcome: "buy",
    reasons,
    priceAtomic: preview.priceAtomic,
    purchaseReason: `本文で確かめられる点：${conditions.operation} の実際の引数、変更前後の設定、${conditions.evidenceKinds.join("・")}、引用できる行。`,
    unknowns: ["対象の関数の権限の設定は添付されていない（本文で確かめる）"],
  };
}
