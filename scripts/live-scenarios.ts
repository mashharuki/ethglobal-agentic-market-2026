// Live scenarios on the public environment that the quickstart (T076) needs and a plain purchase
// does not cover. They use the buyer's real wiring (ENS, the Mirror Node, the public API).
//
//   node scripts/live-scenarios.ts consult <"build error"|"input A"|"input B"|"runtime error"|all>
//        S2 / S3: gives Claude Code the demo consultation (the attachments and the question), takes
//        the facts it extracts, and asks `assess_article` what to do against the public API. Needs
//        the `claude` CLI. Nothing is signed, nothing is spent, no quote is requested.
//   node scripts/live-scenarios.ts stale-payee [--article <id>]
//        S7 / SC-005: takes a REAL 402, but the seller's ENS payee is replaced by another account.
//        The buyer must stop with zero signatures. Nothing is spent.
//   node scripts/live-scenarios.ts concurrent [--article <id>] [--execute]
//        S7 / SC-004: two buy requests for the same version at the same time. Exactly one may pay.
//        Spends 0.01 test USDC once, so it needs --execute. The article must not be one this buyer
//        already owns (default: article-2-approve-beforereleasetime).
//
// Environment (names only): SEPOLIA_RPC_URL, HEDERA_MIRROR_NODE_URL, API_BASE_URL, BUYER_ACCOUNT_ID,
// BUYER_PRIVATE_KEY. Results are appended to docs/demo/test-log.md.

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../apps/buyer-mcp/src/config.ts";
import { createSpendLedger } from "../apps/buyer-mcp/src/ledger/spend.ts";
import { createBuyerRuntime } from "../apps/buyer-mcp/src/runtime.ts";
import { getTokenTransfers } from "../packages/shared/src/index.ts";
import { args, flag, has } from "./lib/args.ts";
import { root } from "./lib/articles.ts";
import {
  CONSULTATIONS,
  canonical,
  newWorkDir,
  parseFacts,
  promptFor,
  runClaude,
} from "./lib/consultations.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const NAME = flag("name") ?? "alice.fetchdog.eth";
const ARTICLE_1 = "article-1-cancel-nopermission";
const ARTICLE = flag("article") ?? "article-2-approve-beforereleasetime";
const PRICE = "10000";

/** What the buyer must decide for each consultation (spec S1-S3). */
const EXPECTED_OUTCOME: Record<string, string> = {
  "runtime error": "buy",
  "build error": "skip",
  "input a": "answer_free",
  "input b": "ask_one",
};

const log: string[] = [];
const say = (line: string) => {
  console.log(line);
  log.push(line);
};

function record(title: string, lines: string[]) {
  const sha = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).stdout.trim();
  const path = join(root, "docs/demo/test-log.md");
  if (!existsSync(path)) writeFileSync(path, "# Live test log\n");
  appendFileSync(
    path,
    `\n## ${title} ${new Date().toISOString()} (commit ${sha})\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`,
  );
  console.log("appended to docs/demo/test-log.md");
}

function setup() {
  const config = loadConfig(process.env);
  const lines: string[] = [];
  const ledger = createSpendLedger({
    read: async () => lines.join("\n"),
    append: async (line) => {
      lines.push(line);
    },
  });
  return { config, ledger, spent: lines };
}

async function consult(which: string): Promise<void> {
  const { config, ledger, spent } = setup();
  const buyer = createBuyerRuntime(config, ledger);
  const selected = CONSULTATIONS.filter(
    (c) => which === "all" || c.name.toLowerCase().includes(which.toLowerCase()),
  );
  if (selected.length === 0) throw new Error(`no consultation matches: ${which}`);
  const work = newWorkDir("live-scenarios");
  const rows: string[] = [];
  let ok = true;
  for (const c of selected) {
    say(`${c.name}: asking Claude Code to extract the facts ...`);
    const run = runClaude(promptFor(c), work);
    if (!run.ok) {
      say(`  stopped: ${run.error}`);
      rows.push(`${c.name}: the extraction failed (${run.error})`);
      ok = false;
      continue;
    }
    const facts = parseFacts(run.stdout);
    const decision = await buyer.assess({
      facts,
      articleId: ARTICLE_1,
      version: 1,
      budgetAtomic: PRICE,
    });
    const key = Object.keys(EXPECTED_OUTCOME).find((k) => c.name.toLowerCase().includes(k)) ?? "";
    const expected = EXPECTED_OUTCOME[key];
    const good = decision.outcome === expected;
    ok &&= good;
    say(`  facts ${canonical(facts)} (${run.seconds}s)`);
    say(
      `  outcome ${decision.outcome}${decision.question ? `: ${decision.question}` : ""} (expected ${expected}) ${good ? "OK" : "DIFFERENT"}`,
    );
    say(`  reasons ${JSON.stringify(decision.reasons)}`);
    rows.push(
      `${c.name}: Claude Code extracted ${canonical(facts)}; assess_article against the public API gave \`${decision.outcome}\` (expected \`${expected}\`)${decision.question ? `, question: "${decision.question}"` : ""}. Nothing signed, nothing spent, no quote requested.`,
    );
  }
  const spentTotal = await ledger.totalSpent();
  say(`spent: ${spentTotal} (spend lines ${spent.length})`);
  rows.push(`Spend recorded during the run: ${spentTotal}.`);
  record("S2/S3 live consultations", rows);
  process.exitCode = ok && spentTotal === 0n ? 0 : 1;
}

async function stalePayee(): Promise<void> {
  const { config, ledger, spent } = setup();
  const buyer = createBuyerRuntime(config, ledger);
  let signatures = 0;
  const STALE = "0.0.99999999";
  const result = await buyer.buy(
    { articleId: ARTICLE, version: 1, maxAmountAtomic: PRICE },
    {
      signPayment: async () => {
        signatures += 1;
        throw new Error("must not be signed");
      },
      resolveSeller: async (name) => {
        const real = await buyer.resolve(name);
        if (real.kind !== "resolved") return real;
        return {
          kind: "resolved",
          resolution: {
            ...real.resolution,
            payTo: { ...real.resolution.payTo, hederaAccountId: STALE },
          },
        };
      },
    },
  );
  const stopped = "stopped" in result;
  const wallet = stopped && (result.checks ?? []).some((c) => c.check === "wallet");
  say(`result: ${stopped ? `stopped (${result.reason})` : "PAID (unexpected)"}`);
  if (stopped) for (const c of result.checks ?? []) say(`  - ${c.check}: ${c.detail}`);
  say(`signatures: ${signatures}, spend lines: ${spent.length}`);
  const ok = stopped && wallet && signatures === 0 && spent.length === 0;
  record("S7 live: stale payee (SC-005)", [
    `A real 402 for ${ARTICLE} v1 was taken from the public API, with the ENS payee of ${NAME} replaced by ${STALE}.`,
    `The buyer ${ok ? "stopped before signing" : "DID NOT behave as expected"}: ${stopped ? result.reason : "it paid"}. Failed checks: ${stopped ? (result.checks ?? []).map((c) => c.check).join(", ") || "none" : "-"}.`,
    `Signatures: ${signatures}. Spend: ${spent.length === 0 ? 0 : "non-zero"}.`,
  ]);
  process.exitCode = ok ? 0 : 1;
}

async function concurrent(): Promise<void> {
  if (!has("execute")) {
    say(
      `plan only: two buy requests for ${ARTICLE} v1 at once; exactly one may pay 0.01 test USDC. Use --execute.`,
    );
    return;
  }
  const { config, ledger, spent } = setup();
  const [one, two] = [createBuyerRuntime(config, ledger), createBuyerRuntime(config, ledger)];
  const input = { articleId: ARTICLE, version: 1, maxAmountAtomic: PRICE };
  const [a, b] = await Promise.all([one.buy(input), two.buy(input)]);
  const paid = [a, b].filter((r) => !("stopped" in r));
  const refused = [a, b].filter((r) => "stopped" in r);
  for (const r of [a, b])
    say(`  ${"stopped" in r ? `stopped: ${r.reason}` : `paid: ${r.transactionId}`}`);
  let transferOk = false;
  const winner = paid[0];
  if (winner !== undefined && !("stopped" in winner)) {
    // The Mirror Node shows a transaction a few seconds after consensus: wait for it.
    let found = null as Awaited<ReturnType<typeof getTokenTransfers>>;
    for (let attempt = 0; attempt < 15 && found === null; attempt += 1) {
      found = await getTokenTransfers(one.mirror, winner.transactionId, "0.0.429274");
      if (found === null) await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    transferOk =
      found?.success === true && found.transfers.some((t) => t.amount === -BigInt(PRICE));
    say(
      `  Mirror Node: transaction ${winner.transactionId} success ${found?.success}, transfers ${JSON.stringify(found?.transfers.map((t) => [t.account, t.amount.toString()]))}`,
    );
  }
  const ok = paid.length === 1 && refused.length === 1 && spent.length === 1 && transferOk;
  say(
    `paid ${paid.length}, refused ${refused.length}, spend lines ${spent.length}: ${ok ? "OK" : "UNEXPECTED"}`,
  );
  record("S7 live: simultaneous purchase (SC-004)", [
    `Two buy requests for ${ARTICLE} v1 from the same buyer at the same time against the public environment.`,
    `Result: ${paid.length} paid, ${refused.length} refused (${refused.map((r) => ("stopped" in r ? r.reason : "")).join("; ")}). Transactions paid: ${paid.map((r) => ("stopped" in r ? "" : r.transactionId)).join(", ") || "none"}.`,
    `Spend lines recorded: ${spent.length}. The Mirror Node shows ${transferOk ? "one successful transfer of 10000" : "NO confirmed transfer"} for the winning transaction.`,
  ]);
  process.exitCode = ok ? 0 : 1;
}

async function main(): Promise<void> {
  const [command, ...rest] = args;
  if (command === "consult") return consult(rest[0] ?? "all");
  if (command === "stale-payee") return stalePayee();
  if (command === "concurrent") return concurrent();
  throw new Error(
    "usage: live-scenarios.ts consult <name|all> | stale-payee | concurrent [--execute]",
  );
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
