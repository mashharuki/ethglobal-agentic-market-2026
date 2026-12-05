import type { Manuscript } from "@fetchdog/shared";
import { ja, type MessageKey } from "../i18n/ja.ts";
import { type Translate, translatorFor } from "../i18n/translate.ts";
import { formatUsdc } from "../receipt/receipt.ts";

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

export const missingLabel = (path: string, t: Translate = translatorFor("ja")): string => {
  const key = `missing.${path}` as MessageKey;
  return key in ja ? t(key) : path;
};

/** An article's latest version as the API gives it back to its author (GET /api/me/articles/:id). */
export interface SavedManuscript {
  title: string;
  markdown: string;
  priceAtomic: string;
  conditions: {
    sdk: string;
    sdkVersion: string;
    environment: string;
    operation: string;
    evidenceKinds: string[];
    exclusions: string[];
  };
}

/** The form filled with what is already saved, so a revision starts from it. */
export function formFromSaved(saved: SavedManuscript): ManuscriptForm {
  return {
    title: saved.title,
    markdown: saved.markdown,
    price: formatUsdc(saved.priceAtomic),
    sdk: saved.conditions.sdk,
    sdkVersion: saved.conditions.sdkVersion,
    environment: saved.conditions.environment,
    operation: saved.conditions.operation,
    evidenceKinds: saved.conditions.evidenceKinds.join("\n"),
    exclusions: saved.conditions.exclusions.join("\n"),
  };
}
