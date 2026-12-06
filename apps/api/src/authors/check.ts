import { createMirrorClient, isTokenAssociated } from "@fetchdog/shared";
import { getAuthor, setUsdcAssociation } from "../storage/d1";

// Registration check (FR-006): can the author's payee account receive the payment asset? A Hedera
// account must have associated a token before it can receive it, so an author who has not is told
// why a buyer would stop, and what to do before checking again.

export type AssociationCheck =
  | { kind: "not_registered" }
  | { kind: "unavailable" }
  | {
      kind: "result";
      tokenId: string;
      associated: boolean;
      accountId: string;
      reason?: string;
      nextStep?: string;
      checkedAt: string;
    };

export async function checkAuthorAssociation(
  deps: { db: D1Database; mirrorUrl: string; asset: string; now: () => Date },
  authorId: string,
): Promise<AssociationCheck> {
  const author = await getAuthor(deps.db, authorId);
  if (author === null) return { kind: "not_registered" };
  let associated: boolean;
  try {
    associated = await isTokenAssociated(
      createMirrorClient(deps.mirrorUrl),
      author.payToAccountId,
      deps.asset,
    );
  } catch {
    return { kind: "unavailable" };
  }
  const checkedAt = deps.now().toISOString();
  await setUsdcAssociation(deps.db, authorId, associated, checkedAt);
  return {
    kind: "result",
    associated,
    accountId: author.payToAccountId,
    tokenId: deps.asset,
    checkedAt,
    ...(!associated && {
      reason: `受け取り口座 ${author.payToAccountId} が、支払いの資産（トークン ${deps.asset}）に関連付けられていません。このままだと、買い手は支払いの前に止まります。`,
      nextStep: `その口座のウォレットで、トークン ${deps.asset} を追加（関連付け）してから、もう一度確認してください。`,
    }),
  };
}
