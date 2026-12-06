import { createMirrorClient, getHcsMessage, parseVersionRecord, sha256Hex } from "@fetchdog/shared";
import { getSeller, getVersion, markSellable } from "../storage/d1";
import { getBody } from "../storage/r2";

// A version becomes sellable only after its HCS record has been read back from the Mirror Node and
// matches what is stored (FR-004). The Worker never writes to HCS and holds no key for it (R-10); the author's wallet writes it.

export type ConfirmOutcome =
  | { kind: "sellable" }
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "mismatch"; reason: ConfirmMismatch }
  | { kind: "unavailable"; reason: string };

type ConfirmMismatch =
  | "wrong_topic"
  | "message_not_found"
  | "not_a_version_record"
  | "other_version"
  | "hash_mismatch"
  | "stored_body_mismatch"
  | "not_author";

export interface ConfirmDeps {
  db: D1Database;
  bodies: R2Bucket;
  mirrorUrl: string;
  /** The one topic whose records count. */
  topicId: string;
}

export async function confirmHcsRecord(
  deps: ConfirmDeps,
  input: {
    authorId: string;
    /** The operator may confirm any article; the record is still checked in full. */
    operator?: boolean;
    articleId: string;
    version: number;
    topicId: string;
    sequence: number;
  },
): Promise<ConfirmOutcome> {
  const [version, seller] = await Promise.all([
    getVersion(deps.db, input.articleId, input.version),
    getSeller(deps.db, input.articleId),
  ]);
  if (version === null || seller === null) return { kind: "not_found" };
  if (input.operator !== true && seller.authorId !== input.authorId) return { kind: "forbidden" };
  if (input.topicId !== deps.topicId) return { kind: "mismatch", reason: "wrong_topic" };

  let message: Awaited<ReturnType<typeof getHcsMessage>>;
  try {
    message = await getHcsMessage(
      createMirrorClient(deps.mirrorUrl),
      input.topicId,
      input.sequence,
    );
  } catch {
    return { kind: "unavailable", reason: "mirror_node_unavailable" };
  }
  if (message === null) return { kind: "mismatch", reason: "message_not_found" };
  // The topic has no submit key, so anyone can write to it. Only a record that the author's own
  // account sent counts; the operator (who may confirm for any article) is exempt.
  if (input.operator !== true && message.payerAccountId !== seller.payToAccountId) {
    return { kind: "mismatch", reason: "not_author" };
  }
  const record = parseVersionRecord(message.message);
  if (record === null) return { kind: "mismatch", reason: "not_a_version_record" };
  if (record.articleId !== input.articleId || record.version !== input.version) {
    return { kind: "mismatch", reason: "other_version" };
  }
  if (record.bodySha256 !== version.bodySha256)
    return { kind: "mismatch", reason: "hash_mismatch" };

  // The recorded hash must also be the hash of the body that is actually stored.
  let stored: string | null;
  try {
    stored = await getBody(deps.bodies, version.bodyR2Key, version.bodySha256);
  } catch {
    stored = null;
  }
  if (stored === null || (await sha256Hex(stored)) !== record.bodySha256) {
    return { kind: "mismatch", reason: "stored_body_mismatch" };
  }

  if (version.state === "sellable") {
    const same = version.hcsTopicId === message.topicId && version.hcsSequence === message.sequence;
    return same ? { kind: "sellable" } : { kind: "mismatch", reason: "other_version" };
  }
  const updated = await markSellable(deps.db, input.articleId, input.version, {
    topicId: message.topicId,
    sequence: message.sequence,
    consensusTimestamp: message.consensusTimestamp,
  });
  return updated ? { kind: "sellable" } : { kind: "mismatch", reason: "other_version" };
}
