import type { Purchase } from "@fetchdog/shared";
import type { VersionRow } from "../storage/d1";

/** The body of a purchase response: the paid Markdown with the version's record. */
export function toPurchase(version: VersionRow, markdown: string, transactionId: string): Purchase {
  return {
    articleId: version.articleId,
    version: version.version,
    markdown,
    bodySha256: version.bodySha256,
    transactionId,
    hcs: {
      topicId: version.hcsTopicId ?? "",
      sequence: version.hcsSequence ?? 0,
      ...(version.hcsConsensusTimestamp !== null && {
        consensusTimestamp: version.hcsConsensusTimestamp,
      }),
    },
  };
}
