import type { Manuscript } from "@fetchdog/shared";

// The author's form as plain functions: price in test USDC to atomic units, one item per line for
// the list fields, and the words for each required item. Kept apart from the screen so it can be
// tested.

export interface ManuscriptForm {
  title: string;
  markdown: string;
  /** Test USDC, for example "0.01". */
  price: string;
  sdk: string;
  sdkVersion: string;
  environment: string;
  operation: string;
  /** One item per line. */
  evidenceKinds: string;
  exclusions: string;
}

/** "0.01" -> "10000" (six decimals), without floating point. null for anything else. */
export function toAtomic(input: string): string | null {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(input.trim());
  if (match === null) return null;
  const atomic = `${match[1]}${(match[2] ?? "").padEnd(6, "0")}`.replace(/^0+(?=\d)/, "");
  return /^[1-9]\d*$/.test(atomic) ? atomic : null;
}

export const parseLines = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

export function buildManuscript(form: ManuscriptForm): Manuscript {
  return {
    title: form.title,
    markdown: form.markdown,
    priceAtomic: toAtomic(form.price) ?? "",
    conditions: {
      sdk: form.sdk,
      sdkVersion: form.sdkVersion,
      environment: form.environment,
      operation: form.operation,
      evidenceKinds: parseLines(form.evidenceKinds),
      exclusions: parseLines(form.exclusions),
    },
  };
}

const LABELS: Record<string, string> = {
  title: "題名",
  markdown: "本文",
  priceAtomic: "価格",
  "conditions.sdk": "対象 SDK",
  "conditions.sdkVersion": "対象 SDK の版",
  "conditions.environment": "環境",
  "conditions.operation": "対象の操作",
  "conditions.evidenceKinds": "証拠の種類",
  "conditions.exclusions": "対象外",
};

export const missingLabel = (path: string): string => LABELS[path] ?? path;
