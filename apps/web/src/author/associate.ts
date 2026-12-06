import type { Hex } from "viem";
import { inspectBuyerAccount } from "../purchase/account.ts";
import { associateWithWallet, recoverWalletPublicKey } from "../purchase/activate.ts";

export async function associatePayee(
  mirrorUrl: string,
  address: string,
  accountId: string,
  tokenId: string,
  signHash: (hash: Hex) => Promise<Hex>,
) {
  if (!/^0\.0\.[1-9]\d*$/.test(tokenId)) throw Error("invalid_token");
  const account = await inspectBuyerAccount(mirrorUrl, address, tokenId);
  if (account.kind === "mirror_unavailable") throw Error("mirror_unavailable");
  if (account.kind === "no_account" || account.accountId !== accountId)
    throw Error("wallet_mismatch");
  if (account.kind === "unsupported_key") throw Error("unsupported_key");
  if (account.kind === "ready" && account.associated) return;
  const publicKey =
    account.kind === "ready" ? account.publicKey : await recoverWalletPublicKey(address, signHash);
  await associateWithWallet({ accountId, tokenId, publicKey, signHash });
}
