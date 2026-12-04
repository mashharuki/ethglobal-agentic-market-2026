import {
  encodeVersionRecord,
  type HcsMessage,
  listHcsMessages,
  type MirrorClient,
  parseVersionRecord,
  type VersionRecord,
} from "../../packages/shared/src/index.ts";

// Writing a version's record to HCS, safe to stop and run again (US3 AS5, FR-004). The version is
// recorded at most once: before submitting, the topic is searched for the record, and the submit
// transaction id is saved the moment it is known. A new submit happens only when no record exists
// and the earlier transaction can no longer be accepted by the network.

/** A Hedera transaction is valid for at most this long after its start time. */
const SUBMIT_VALIDITY_MS = 180_000;
const MAX_PAGES = 10;

export interface PublishState {
  articleId: string;
  version: number;
  submitTxId: string;
  submittedAt: string;
}

export interface PublishDeps {
  mirror: MirrorClient;
  topicId: string;
  /** Sends the message to the topic and returns the transaction id as soon as it is accepted. */
  submit(message: string): Promise<{ submitTxId: string }>;
  /** Asks the API to confirm the record (it reads the Mirror Node itself). */
  confirm(ref: {
    topicId: string;
    sequence: number;
  }): Promise<{ ok: true } | { ok: false; status: number; reason?: string }>;
  state: { load(): Promise<PublishState | null>; save(state: PublishState): Promise<void> };
  now(): Date;
  sleep(ms: number): Promise<void>;
  pollAttempts?: number;
  pollIntervalMs?: number;
}

export interface PublishInput {
  articleId: string;
  version: number;
  bodySha256: string;
}

export interface PublishResult {
  topicId: string;
  sequence: number;
  consensusTimestamp: string;
  how: "submitted" | "found_on_ledger";
}

/** A submit is on its way but not visible yet. Run the command again a little later. */
export class PublishPendingError extends Error {
  constructor() {
    super("the HCS record has been submitted but is not visible on the Mirror Node yet; run again");
    this.name = "PublishPendingError";
  }
}

/** The ledger already holds a different record for this version. Versions never change. */
export class VersionConflictError extends Error {
  readonly sequence: number;
  constructor(sequence: number) {
    super(`HCS message ${sequence} already records a different body for this version`);
    this.name = "VersionConflictError";
    this.sequence = sequence;
  }
}

type Found = { message: HcsMessage; record: VersionRecord };

async function findRecord(deps: PublishDeps, input: PublishInput): Promise<Found | null> {
  let nextPath: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { messages, next } = await listHcsMessages(deps.mirror, deps.topicId, { nextPath });
    for (const message of messages) {
      const record = parseVersionRecord(message.message);
      if (record?.articleId === input.articleId && record.version === input.version) {
        return { message, record };
      }
    }
    if (next === null) return null;
    nextPath = next;
  }
  return null;
}

async function waitForRecord(deps: PublishDeps, input: PublishInput): Promise<Found | null> {
  const attempts = deps.pollAttempts ?? 20;
  for (let i = 0; i < attempts; i += 1) {
    const found = await findRecord(deps, input);
    if (found) return found;
    await deps.sleep(deps.pollIntervalMs ?? 1500);
  }
  return null;
}

export async function publishVersion(
  deps: PublishDeps,
  input: PublishInput,
): Promise<PublishResult> {
  let found = await findRecord(deps, input);
  let how: PublishResult["how"] = "found_on_ledger";

  if (found === null) {
    const state = await deps.state.load();
    const sameVersion = state?.articleId === input.articleId && state.version === input.version;
    const recent =
      sameVersion &&
      deps.now().getTime() - new Date(state.submittedAt).getTime() < SUBMIT_VALIDITY_MS;
    if (recent) {
      found = await waitForRecord(deps, input);
      if (found === null) throw new PublishPendingError();
    } else {
      const { submitTxId } = await deps.submit(encodeVersionRecord(input));
      // Saved before anything else: if the process stops now, a rerun waits for this one.
      await deps.state.save({
        articleId: input.articleId,
        version: input.version,
        submitTxId,
        submittedAt: deps.now().toISOString(),
      });
      found = await waitForRecord(deps, input);
      if (found === null) throw new PublishPendingError();
      how = "submitted";
    }
  }

  if (found.record.bodySha256 !== input.bodySha256) {
    throw new VersionConflictError(found.message.sequence);
  }
  const ref = { topicId: found.message.topicId, sequence: found.message.sequence };
  const confirmed = await deps.confirm(ref);
  if (!confirmed.ok) {
    throw new Error(
      `the API did not accept the record (${confirmed.status}${confirmed.reason ? `: ${confirmed.reason}` : ""})`,
    );
  }
  return { ...ref, consensusTimestamp: found.message.consensusTimestamp, how };
}
