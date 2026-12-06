import { buyerAsset, hostedBuyerUrl } from "@fetchdog/shared";
import type { Hex } from "viem";
import { config } from "../config.ts";
import { inspectBuyerAccount } from "../purchase/account.ts";
import { associateWithWallet, recoverWalletPublicKey } from "../purchase/activate.ts";
import { buyWithWallet } from "../purchase/buy.ts";

export interface Session {
  offline?: boolean;
  secret: string;
  address: string;
  expires: number;
  remaining: number;
  association: boolean;
  active: boolean;
}
interface Job {
  id: string;
  article: string;
  version: number;
  price: number;
}
export async function post(secret: string, path: string, body: unknown = {}, access?: string) {
  const r = await fetch(hostedBuyerUrl + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
      ...(access ? { "X-Privy-Token": access } : {}),
    },
    body: JSON.stringify(body),
    redirect: "error",
  });
  if (!r.ok) {
    if (path === "/approve" || path === "/activate") {
      const data = (await r.json().catch(() => null)) as { error?: unknown } | null;
      const reason = typeof data?.error === "string" ? data.error : "";
      if (
        ["login_required", "wrong_wallet", "invalid_expiry", "delegation_missing"].includes(reason)
      )
        throw Error(reason);
    }
    throw Error(path !== "/approve" && r.status === 401 ? "session_expired" : "network_error");
  }
  return r.json();
}
export async function serveWallet(
  s: Session,
  sign: (hash: Hex) => Promise<Hex>,
  notice: (message: string) => void,
) {
  const live = () => s.active && Date.now() < s.expires;
  let delivery: { id: string; unsigned: boolean; result: string } | undefined;
  while (live()) {
    try {
      if (delivery) {
        await post(s.secret, "/finish", delivery);
        delivery = undefined;
        if (!live()) break;
      }
      const { job } = (await post(s.secret, "/claim")) as { job: Job | null };
      if (job && live()) {
        let signed = false;
        const guardedSign = async (hash: Hex) => {
          if (!live()) throw Error("session_expired");
          await post(s.secret, "/valid");
          if (!live()) throw Error("session_expired");
          signed = true;
          return sign(hash);
        };
        let result: unknown;
        try {
          const account = await inspectBuyerAccount(config.mirrorUrl, s.address, buyerAsset);
          if (account.kind !== "ready" && account.kind !== "no_key")
            throw Error("Check wallet_status and fund the Hedera account before retrying.");
          if (job.version === 0 && job.article === "USDC") {
            if (!s.association) throw Error("Association not authorized.");
            if (account.kind !== "ready" || !account.associated) {
              const publicKey =
                account.kind === "no_key"
                  ? await recoverWalletPublicKey(s.address, guardedSign)
                  : account.publicKey;
              await associateWithWallet({
                accountId: account.accountId,
                publicKey,
                tokenId: buyerAsset,
                signHash: guardedSign,
              });
            }
            s.association = false;
            result = { associated: true, accountId: account.accountId, tokenId: buyerAsset };
          } else {
            if (account.kind !== "ready" || !account.associated)
              throw Error("Run associate_usdc first.");
            if (!Number.isSafeInteger(job.price) || job.price < 1 || job.price > s.remaining)
              throw Error("Budget exceeded.");
            if (BigInt(account.balanceAtomic) < BigInt(job.price))
              throw Error("Check wallet_status and top up test USDC on Hedera Testnet.");
            // Reserve locally before any signature, also enforcing the human-approved budget at the wallet.
            let reserved = false;
            const purchase = await buyWithWallet({
              articleId: job.article,
              version: job.version,
              priceAtomic: String(job.price),
              account,
              onPreflight: (receipt) => {
                if (receipt.asset !== buyerAsset || receipt.amount !== String(job.price))
                  throw Error("Quote changed.");
              },
              signHash: async (hash) => {
                if (!reserved) {
                  s.remaining -= job.price;
                  reserved = true;
                }
                return guardedSign(hash);
              },
            });
            result =
              "stopped" in purchase ||
              purchase.citation.verified ||
              purchase.citation.reason === "no_quotable_line"
                ? purchase
                : { error: "verification_failed", transactionId: purchase.transactionId };
          }
        } catch (e) {
          result = {
            stopped: true,
            reason:
              e instanceof Error &&
              /^(Run associate|Budget exceeded|Association not|Check wallet_status)/.test(e.message)
                ? e.message
                : "Wallet action failed; check wallet_status and the transaction history.",
          };
        }
        delivery = { id: job.id, unsigned: !signed, result: JSON.stringify(result) };
        notice("job");
        continue;
      }
    } catch (e) {
      if (e instanceof Error && e.message === "session_expired") {
        s.active = false;
        break;
      }
      notice("retry");
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  notice("ended");
}
