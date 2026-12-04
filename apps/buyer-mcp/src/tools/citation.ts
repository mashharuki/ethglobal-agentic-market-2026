import { sha256Hex } from "@fetchdog/shared";

// The line the buyer quotes must exist in the body it received, and that body must be the one the
// version record (HCS) names (FR-014, SC-003). Both are checked on the buyer's machine, after the
// body arrives and before anything is shown as a citation.

export type CitationCheck =
  | { ok: true }
  | { ok: false; reason: "hash_mismatch" | "not_found" | "too_short" };

/** Shorter quotes match almost any body, so they are not accepted as evidence. */
const MIN_QUOTE_LENGTH = 8;

const QUOTABLE_HEADING = /^#{1,6}\s*引用できる一行\s*$/;

/** Drops a blockquote marker and collapses runs of whitespace, so layout never decides a match. */
const normalizeLine = (line: string): string =>
  line
    .replace(/^\s*>\s?/, "")
    .replace(/\s+/g, " ")
    .trim();

export async function checkCitation(input: {
  markdown: string;
  expectedSha256: string;
  quote: string;
}): Promise<CitationCheck> {
  if ((await sha256Hex(input.markdown)) !== input.expectedSha256) {
    return { ok: false, reason: "hash_mismatch" };
  }
  const quote = normalizeLine(input.quote);
  if (quote.length < MIN_QUOTE_LENGTH) return { ok: false, reason: "too_short" };
  // One line of the body must contain the whole quote: pieces of two lines are not a quotation.
  const found = input.markdown.split("\n").some((line) => normalizeLine(line).includes(quote));
  return found ? { ok: true } : { ok: false, reason: "not_found" };
}

/** The author's marked quotable line: the blockquote under "引用できる一行". null if absent. */
export function extractQuotableLine(markdown: string): string | null {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => QUOTABLE_HEADING.test(line.trim()));
  if (start === -1) return null;
  const quoted: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line.trim())) break;
    if (/^\s*>/.test(line)) quoted.push(normalizeLine(line));
    else if (quoted.length > 0 && line.trim() === "") break;
  }
  const text = quoted.join(" ").trim();
  return text === "" ? null : text;
}
