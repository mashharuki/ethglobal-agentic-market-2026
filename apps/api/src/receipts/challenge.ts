import { redeemMessage, toMirrorTransactionId } from "@fetchdog/shared";
import { getVersion, issueChallenge } from "../storage/d1";

// A redeem challenge: a one-time random value the server issues for one article version and one
// transaction. It expires quickly and is used at most once (research R-08), which closes the replay
// window that a timestamp alone would leave open.

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

export type ChallengeOutcome =
  | { kind: "issued"; nonce: string; message: string; expiresAt: string }
  | { kind: "bad_request" }
  | { kind: "not_found" };

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createChallenge(
  deps: { db: D1Database; origin: string; now: () => Date },
  input: { articleId: unknown; version: unknown; transactionId: unknown },
): Promise<ChallengeOutcome> {
  const { articleId, version, transactionId } = input;
  if (
    typeof articleId !== "string" ||
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    typeof transactionId !== "string"
  ) {
    return { kind: "bad_request" };
  }
  let tx: string;
  try {
    tx = toMirrorTransactionId(transactionId);
  } catch {
    return { kind: "bad_request" };
  }
  if ((await getVersion(deps.db, articleId, version)) === null) return { kind: "not_found" };
  const nonce = randomNonce();
  const expiresAt = new Date(deps.now().getTime() + CHALLENGE_TTL_MS).toISOString();
  await issueChallenge(deps.db, { nonce, articleId, version, origin: deps.origin, expiresAt });
  return {
    kind: "issued",
    nonce,
    expiresAt,
    message: redeemMessage({
      articleId,
      version,
      transactionId: tx,
      origin: deps.origin,
      nonce,
      expiresAt,
    }),
  };
}
