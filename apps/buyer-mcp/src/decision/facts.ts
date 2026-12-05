import { type LocalFacts, LocalFactsSchema } from "@fetchdog/shared";

// LocalFacts are what the buyer's AI extracts from the developer's error and code (research R-04).
// The extraction is an LLM step and so not deterministic; everything after it is. This file makes
// the facts canonical so that spelling, case and spacing never change the decision (FR-012).
// The code and the error text themselves never leave the developer's machine (FR-008): only
// these few normalized fields are used downstream.

const lower = (value: string): string => value.trim().toLowerCase();

/** Solidity integer types and `bigint` are the same type on the TypeScript side. */
const canonicalType = (type: string): string => {
  const t = type.replace(/\s+/g, "").toLowerCase();
  return /^u?int\d*$/.test(t) ? "bigint" : t;
};

/** Splits on commas that are not inside brackets, so `Map<a, b>` stays one type. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if ("<([{".includes(char)) depth += 1;
    if (">)]}".includes(char)) depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts;
}

/** `(txId: uint256, options: Options)` and `bigint, Options` both become `bigint,options`. */
function normalizeArgumentShape(shape: string): string {
  const inner = shape.trim().replace(/^\((.*)\)$/s, "$1");
  return splitTopLevel(inner)
    .map((part) => (part.includes(":") ? part.slice(part.indexOf(":") + 1) : part))
    .map(canonicalType)
    .filter((part) => part.length > 0)
    .join(",");
}

/** Validates the extracted facts against the agreed shape and normalizes them. Throws if invalid. */
export function normalizeFacts(input: unknown): LocalFacts {
  const facts = LocalFactsSchema.parse(input);
  return {
    errorKind: facts.errorKind,
    sdk: lower(facts.sdk),
    sdkVersion: facts.sdkVersion.trim(),
    ...(facts.method !== undefined && { method: lower(facts.method) }),
    ...(facts.argumentShape !== undefined && {
      argumentShape: normalizeArgumentShape(facts.argumentShape),
    }),
    ...(facts.errorName !== undefined && { errorName: lower(facts.errorName) }),
    ...(facts.attachedPermissionFunctions !== undefined && {
      attachedPermissionFunctions: [...new Set(facts.attachedPermissionFunctions.map(lower))]
        .filter((name) => name !== "")
        .sort(),
    }),
  };
}
