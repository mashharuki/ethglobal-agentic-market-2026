import { buyerAsset } from "@fetchdog/shared";
import type { Hex } from "viem";
import { inspectBuyerAccount } from "../../../web/src/purchase/account.ts";
import { associateWithWallet, recoverWalletPublicKey } from "../../../web/src/purchase/activate.ts";
import { executeWalletPurchase } from "../../../web/src/purchase/execute.ts";
import { signDelegatedHash } from "./delegation.ts";
import { active, type Env, type Grant } from "./session.ts";

interface Job {
  id: string;
  article: string;
  version: number;
  price: number;
}
const mirrorUrl = "https://testnet.mirrornode.hedera.com";

async function execute(env: Env, g: Grant, job: Job, signHash: (hash: Hex) => Promise<Hex>) {
  const account = await inspectBuyerAccount(mirrorUrl, g.address, buyerAsset);
  if (account.kind !== "ready" && account.kind !== "no_key")
    throw Error("Check wallet_status before retrying.");
  if (job.article === "USDC" && job.version === 0 && g.allow_association) {
    if (account.kind !== "ready" || !account.associated) {
      const publicKey =
        account.kind === "ready"
          ? account.publicKey
          : await recoverWalletPublicKey(g.address, signHash);
      await associateWithWallet({
        accountId: account.accountId,
        publicKey,
        tokenId: buyerAsset,
        signHash,
      });
    }
    return { associated: true, accountId: account.accountId, tokenId: buyerAsset };
  }
  if (account.kind !== "ready" || !account.associated) throw Error("Run associate_usdc first.");
  if (job.price <= 0 || job.price > g.budget || BigInt(account.balanceAtomic) < BigInt(job.price))
    throw Error("Check wallet_status before retrying.");
  const result = await executeWalletPurchase(
    {
      articleId: job.article,
      version: job.version,
      priceAtomic: String(job.price),
      account,
      signHash,
      onPreflight: (receipt) => {
        if (receipt.asset !== buyerAsset || receipt.amount !== String(job.price))
          throw Error("Quote changed.");
      },
    },
    {
      mirrorUrl,
      sepoliaRpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
      apiBaseUrl: env.API_URL,
    },
    (u, i) => env.API.fetch(u, i),
  );
  return "stopped" in result ||
    result.citation.verified ||
    result.citation.reason === "no_quotable_line"
    ? result
    : { error: "verification_failed", transactionId: result.transactionId };
}

// Both the originating request and a status poll can resume a queued job. Only the
// atomic claim wins. A working job with an unknown outcome must never be re-signed.
export async function runOfflineJob(env: Env, g: Grant, id: string, run = execute) {
  const walletId = g.wallet_id;
  if (!walletId) return;
  const job =
    await env.DB.prepare(`UPDATE buyer_jobs SET state='working',claimed_at=? WHERE id=? AND session=? AND state='queued'
    AND EXISTS(SELECT 1 FROM buyer_sessions WHERE id=? AND revoked=0 AND expires>? AND wallet_id=? AND activated=1)
    RETURNING id,article,version,price`)
      .bind(Date.now(), id, g.id, g.id, Date.now(), walletId)
      .first<Job>();
  if (!job) return;
  let attempted = false;
  let result: unknown;
  try {
    result = await run(env, g, job, async (hash) => {
      if (!(await active(env.DB, g.id))) throw Error("Session ended.");
      attempted = true;
      return signDelegatedHash(env, walletId, hash, g.expires);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    result = {
      stopped: true,
      reason: [
        "Run associate_usdc first.",
        "Check wallet_status before retrying.",
        "Session ended.",
      ].includes(message)
        ? message
        : attempted
          ? "Signature or settlement unconfirmed. Check transaction history."
          : "Purchase preflight failed.",
    };
  }
  const stopped =
    typeof result === "object" && result !== null && "stopped" in result && result.stopped;
  await env.DB.prepare(
    "UPDATE buyer_jobs SET state=?,result=? WHERE id=? AND session=? AND state='working'",
  )
    .bind(
      stopped && !attempted ? "unsigned" : stopped && attempted ? "unconfirmed" : "done",
      JSON.stringify(result),
      id,
      g.id,
    )
    .run();
}
