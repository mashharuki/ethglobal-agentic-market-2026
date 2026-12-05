import { sha256Hex } from "../hash.ts";
import { parseVersionRecord } from "../hcs-record.ts";
import { getHcsMessage, type MirrorClient } from "../mirror.ts";
import type { Purchase } from "../schemas.ts";
import { checkCitation, extractQuotableLine } from "./citation.ts";

// What the buyer checks about a body it received, however it got it (a purchase or a redeem):
// the body hashes to the value on the version record, that record on HCS names this article and
// version and the same hash, and the line it will quote exists in the body (FR-014, SC-003).

export interface CitationResult {
  quote: string | null;
  verified: boolean;
  reason?: string;
}

async function hcsRecordMatches(mirror: MirrorClient, purchase: Purchase): Promise<boolean> {
  try {
    const message = await getHcsMessage(mirror, purchase.hcs.topicId, purchase.hcs.sequence);
    const record = message === null ? null : parseVersionRecord(message.message);
    return (
      record !== null &&
      record.articleId === purchase.articleId &&
      record.version === purchase.version &&
      record.bodySha256 === purchase.bodySha256
    );
  } catch {
    return false;
  }
}

/** `expectedSha256` is the hash the buyer saw before paying; a redeem has only the record itself. */
export async function verifyPurchase(
  mirror: MirrorClient,
  purchase: Purchase,
  expectedSha256: string = purchase.bodySha256,
  selectedQuote?: string,
): Promise<CitationResult> {
  const quote = selectedQuote ?? extractQuotableLine(purchase.markdown);
  if (quote === null) {
    const reason =
      (await sha256Hex(purchase.markdown)) !== expectedSha256 ||
      purchase.bodySha256 !== expectedSha256
        ? "hash_mismatch"
        : (await hcsRecordMatches(mirror, purchase))
          ? "no_quotable_line"
          : "hcs_record_mismatch";
    return { quote, verified: false, reason };
  }
  const cited = await checkCitation({ markdown: purchase.markdown, expectedSha256, quote });
  const recorded =
    purchase.bodySha256 === expectedSha256 && (await hcsRecordMatches(mirror, purchase));
  const verified = cited.ok && recorded;
  return {
    quote,
    verified,
    ...(!verified && { reason: cited.ok ? "hcs_record_mismatch" : cited.reason }),
  };
}
