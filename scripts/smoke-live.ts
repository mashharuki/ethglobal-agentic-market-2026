// Live check of the first demo (S1) on the public environment (T043): a real ENS name, the real
// seller MCP, a real 402, a real payment on Hedera Testnet, the body, and the citation check.
//
//   node scripts/smoke-live.ts            plan: everything up to the signature (nothing is signed
//                                         or paid): ENS, identity, the seller MCP, the assessment,
//                                         the 402 and the preflight checks
//   node scripts/smoke-live.ts --execute  also signs and pays 0.01 test USDC, checks the body, and
//                                         appends the result to docs/demo/test-log.md
//   node scripts/smoke-live.ts --redeem <transaction id>
//                                         S5: get the purchased version again WITHOUT paying, by
//                                         signing a one-time challenge with the buyer's key. Spends
//                                         nothing; appends the result to docs/demo/test-log.md
//
// Environment (names only, never printed): SEPOLIA_RPC_URL, HEDERA_MIRROR_NODE_URL, API_BASE_URL,
// BUYER_ACCOUNT_ID, BUYER_PRIVATE_KEY. Options: --name <ens name> (default alice.fetchdog.eth),
// --article <id> (default article-1-cancel-nopermission).

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../apps/buyer-mcp/src/config.ts";
import { createSpendLedger } from "../apps/buyer-mcp/src/ledger/spend.ts";
import { createBuyerRuntime } from "../apps/buyer-mcp/src/runtime.ts";
import { toMirrorTransactionId } from "../packages/shared/src/index.ts";
import { root } from "./lib/articles.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
};
const execute = args.includes("--execute");
const redeemAt = args.indexOf("--redeem");
const REDEEM_TX = redeemAt === -1 ? null : (args[redeemAt + 1] ?? "");
const NAME = flag("name", "alice.fetchdog.eth");
const ARTICLE = flag("article", "article-1-cancel-nopermission");
const PRICE = "10000"; // 0.01 test USDC

/** The first demo's situation, as the buyer's AI would extract it (docs/demo/articles/inputs). */
const FACTS = {
  errorKind: "runtime",
  method: "cancelTimeLockExecution",
  argumentShape: "bigint",
  errorName: "NoPermission",
  sdk: "@bloxchain/sdk",
  sdkVersion: "2.0.2",
} as const;

class PlanStop extends Error {}

const timings: [string, number][] = [];
async function step<T>(label: string, run: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await run();
  } finally {
    timings.push([label, Date.now() - started]);
  }
}

function fail(message: string): never {
  throw new Error(message);
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const spent: string[] = [];
  const ledger = createSpendLedger({
    read: async () => spent.join("\n"),
    append: async (line) => {
      spent.push(line);
    },
  });
  const buyer = createBuyerRuntime(config, ledger);
  const startedAll = Date.now();

  if (REDEEM_TX !== null) {
    const started = Date.now();
    const result = await buyer.redeem({ articleId: ARTICLE, version: 1, transactionId: REDEEM_TX });
    const ms = Date.now() - started;
    if ("stopped" in result) {
      console.log(`redeem stopped: ${result.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`redeemed ${result.articleId} v${result.version} without paying (${ms} ms)`);
    console.log(`   transaction ${result.transactionId}  sha256 ${result.bodySha256}`);
    console.log(`   citation verified: ${result.citation.verified}  "${result.citation.quote}"`);
    const sha = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).stdout.trim();
    const logPath = join(root, "docs/demo/test-log.md");
    if (!existsSync(logPath)) writeFileSync(logPath, "# Live test log\n");
    appendFileSync(
      logPath,
      `\n## S5 live redeem ${new Date().toISOString()} (commit ${sha})\n\n- ${ARTICLE} v1 returned again for transaction ${result.transactionId} with a signature from the buyer's key and a one-time challenge; no payment, no spend.\n- Body sha256 ${result.bodySha256}; citation verified against the body and the HCS record: ${result.citation.verified}\n- Time: ${ms} ms\n`,
    );
    console.log("appended to docs/demo/test-log.md");
    if (!result.citation.verified) process.exitCode = 1;
    return;
  }

  const resolved = await step("resolve the ENS name", () => buyer.resolve(NAME));
  if (resolved.kind !== "resolved") fail(`ENS name not resolved: ${JSON.stringify(resolved)}`);
  const r = resolved.resolution;
  console.log(`1. ENS ${r.ensName}`);
  console.log(`   endpoint ${r.mcpEndpoint}`);
  console.log(`   payTo ${r.payTo.hederaAccountId}  asset ${r.paymentPreference.asset}`);
  console.log(`   identity ${JSON.stringify(r.identity)}`);
  if (!(r.identity.ensToRegistry && r.identity.registryToEns && r.identity.walletMatchesPayTo)) {
    fail("identity checks are not all true");
  }

  const mcp = await step("seller MCP initialize", () =>
    fetch(r.mcpEndpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "smoke", version: "0" },
        },
      }),
    }),
  );
  const mcpText = await mcp.text();
  if (!mcp.ok || !mcpText.includes("fetchdog-seller"))
    fail(`seller MCP did not answer (${mcp.status})`);
  console.log(`2. seller MCP answers (${mcp.status})`);

  const decision = await step("assess", () =>
    buyer.assess({ facts: FACTS, articleId: ARTICLE, version: 1, budgetAtomic: PRICE }),
  );
  console.log(`3. assessment: ${decision.outcome}; reasons ${JSON.stringify(decision.reasons)}`);
  if (decision.outcome !== "buy") fail(`expected buy, got ${decision.outcome}`);
  console.log(`   purchase reason: ${decision.purchaseReason}`);

  const input = { articleId: ARTICLE, version: 1, maxAmountAtomic: PRICE };
  const result = await step("buy (402, preflight, pay, body)", () =>
    buyer
      .buy(
        input,
        execute
          ? undefined
          : {
              signPayment: async () => {
                throw new PlanStop("plan mode: stopped before signing");
              },
            },
      )
      .catch((error: unknown) => {
        if (error instanceof PlanStop) return null;
        throw error;
      }),
  );
  if (result === null) {
    console.log("4. the 402 was taken and every check before signing passed.");
    console.log("   plan only: nothing was signed or paid (use --execute)");
    return;
  }
  if ("stopped" in result) {
    console.log(`4. stopped: ${result.reason}`);
    for (const c of result.checks ?? []) console.log(`   - ${c.check}: ${c.detail}`);
    process.exitCode = 1;
    return;
  }
  const tx = toMirrorTransactionId(result.transactionId);
  console.log(`4. paid. transaction https://hashscan.io/testnet/transaction/${tx}`);
  console.log(`   HCS ${result.hcs.topicId}#${result.hcs.sequence}  sha256 ${result.bodySha256}`);
  console.log(`   citation verified: ${result.citation.verified}  "${result.citation.quote}"`);

  // The same buyer asking again must not pay again.
  const again = await step("second purchase attempt", () => buyer.buy(input));
  const noSecondSpend = "stopped" in again && spent.length === 1;
  console.log(`5. second attempt refused, no second spend: ${noSecondSpend}`);

  const total = Date.now() - startedAll;
  const sha = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).stdout.trim();
  const log = [
    `\n## S1 live run ${new Date().toISOString()} (commit ${sha})`,
    "",
    `- ENS name: ${r.ensName} (endpoint ${r.mcpEndpoint})`,
    `- Article: ${ARTICLE} v1, price ${PRICE} atomic (0.01 test USDC)`,
    `- Transaction: https://hashscan.io/testnet/transaction/${tx}`,
    `- HCS record: ${result.hcs.topicId}#${result.hcs.sequence}, body sha256 ${result.bodySha256}`,
    `- Citation verified against the body and the HCS record: ${result.citation.verified}`,
    `- Second attempt refused, no second spend: ${noSecondSpend}`,
    `- Timings (ms): ${timings.map(([l, ms]) => `${l} ${ms}`).join("; ")}; total ${total}`,
    "",
  ].join("\n");
  const logPath = join(root, "docs/demo/test-log.md");
  if (!existsSync(logPath)) writeFileSync(logPath, "# Live test log\n");
  appendFileSync(logPath, log);
  console.log(`total ${total} ms. Appended to docs/demo/test-log.md`);
  if (!result.citation.verified || !noSecondSpend) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
