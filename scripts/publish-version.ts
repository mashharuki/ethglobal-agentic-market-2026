// Records each article version on HCS and asks the API to confirm it (T057, FR-004).
//
//   node scripts/publish-version.ts --create-topic [--open] [--execute]
//        creates the HCS topic for version records (submit key = the operator key). With --open
//        the topic has no submit key, so authors can record their own versions from their wallets;
//        the API then accepts a record only when the author's own account sent it.
//   node scripts/publish-version.ts [--execute]
//        for every stored demo article version: records it on HCS (once, even if the run is
//        stopped and repeated) and calls the API to confirm it, which makes it sellable
//
// Without --execute nothing is sent. Environment (names only, never printed):
//   OPERATOR_HEDERA_PRIVATE_KEY  ECDSA key of the Hedera account that pays and signs
//   OPERATOR_API_TOKEN           the operator token set as a Wrangler secret on the API
//   HCS_TOPIC_ID or --topic      the topic that holds version records
//   API_BASE_URL or --api        the deployed API
// Only ECDSA accounts are supported (R-15).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  AccountId,
  Client,
  PrivateKey,
  TopicCreateTransaction,
  TopicId,
  TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import { privateKeyToAccount } from "viem/accounts";
import {
  accountIdForEvmAddress,
  createMirrorClient,
  toMirrorTransactionId,
} from "../packages/shared/src/index.ts";
import { args, flag } from "./lib/args.ts";
import { loadArticles, root } from "./lib/articles.ts";
import { type PublishState, publishVersion } from "./lib/publish.ts";
import { safeErrorText } from "./lib/safe-error.ts";

const execute = args.includes("--execute");

function need(value: string | undefined, name: string): string {
  if (value === undefined || value === "") throw new Error(`${name} is required`);
  return value;
}

const MIRROR_URL = flag("mirror") ?? "https://testnet.mirrornode.hedera.com";
const stateFile = join(root, ".fetchdog", "publish-state.json");

function loadState(): Record<string, PublishState> {
  return existsSync(stateFile)
    ? (JSON.parse(readFileSync(stateFile, "utf8")) as Record<string, PublishState>)
    : {};
}

async function main(): Promise<void> {
  const keyHex = need(
    process.env.OPERATOR_HEDERA_PRIVATE_KEY,
    "OPERATOR_HEDERA_PRIVATE_KEY",
  ).replace(/^0x/i, "");
  const key = PrivateKey.fromStringECDSA(keyHex);
  const mirror = createMirrorClient(MIRROR_URL);
  const evm = privateKeyToAccount(`0x${keyHex}`).address;
  const accountId = await accountIdForEvmAddress(mirror, evm);
  if (accountId === null) throw new Error("the operator key does not belong to a Hedera account");
  console.log(`operator account: ${accountId}`);
  const client = Client.forTestnet().setOperator(AccountId.fromString(accountId), key);

  if (args.includes("--create-topic")) {
    const kind = args.includes("--open") ? "an open topic (no submit key)" : "a topic";
    if (!execute) return console.log(`plan only: would create ${kind} (use --execute)`);
    const create = new TopicCreateTransaction().setTopicMemo("FetchDog article versions");
    if (!args.includes("--open")) create.setSubmitKey(key.publicKey);
    const response = await create.execute(client);
    const topicId = (await response.getReceipt(client)).topicId?.toString();
    return console.log(
      `created topic ${topicId}. Set HCS_TOPIC_ID to it (apps/api/wrangler.jsonc) and redeploy.`,
    );
  }

  const topicId = need(flag("topic") ?? process.env.HCS_TOPIC_ID, "HCS_TOPIC_ID or --topic");
  const api = need(flag("api") ?? process.env.API_BASE_URL, "API_BASE_URL or --api").replace(
    /\/+$/,
    "",
  );
  const token = need(process.env.OPERATOR_API_TOKEN, "OPERATOR_API_TOKEN");
  const articleId = flag("article");
  const versionArg = flag("version");
  let articles: { id: string; version: number; bodySha256: string }[];
  if (articleId !== undefined || versionArg !== undefined) {
    const version = Number(versionArg);
    if (!articleId || !Number.isSafeInteger(version) || version < 1)
      throw new Error("Provide --article ID and --version N together");
    const response = await fetch(
      `${api}/api/articles/${encodeURIComponent(articleId)}/versions/${version}/publication`,
      { headers: { Authorization: `Bearer ${token}` }, redirect: "error" },
    );
    if (!response.ok) throw new Error(`publication lookup failed (${response.status})`);
    const row = (await response.json()) as {
      id: string;
      version: number;
      bodySha256: string;
      state: string;
    };
    if (row.id !== articleId || row.version !== version || !/^[0-9a-f]{64}$/.test(row.bodySha256))
      throw new Error("Invalid publication metadata");
    if (row.state === "sellable") {
      client.close();
      return console.log("Already confirmed");
    }
    articles = [row];
  } else articles = await loadArticles();
  const states = loadState();

  for (const article of articles) {
    const id = `${article.id}#${article.version}`;
    if (!execute) {
      console.log(`${id}: would be recorded on topic ${topicId} and confirmed (use --execute)`);
      continue;
    }
    const result = await publishVersion(
      {
        mirror,
        topicId,
        submit: async (message) => {
          const response = await new TopicMessageSubmitTransaction({
            topicId: TopicId.fromString(topicId),
            message,
          }).execute(client);
          return { submitTxId: toMirrorTransactionId(response.transactionId.toString()) };
        },
        confirm: async (ref) => {
          const response = await fetch(
            `${api}/api/articles/${article.id}/versions/${article.version}/hcs`,
            {
              method: "POST",
              headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify(ref),
            },
          );
          if (response.ok) return { ok: true };
          const body = (await response.json().catch(() => ({}))) as {
            reason?: string;
            error?: string;
          };
          return { ok: false, status: response.status, reason: body.reason ?? body.error };
        },
        state: {
          load: async () => states[id] ?? null,
          save: async (state) => {
            states[id] = state;
            mkdirSync(dirname(stateFile), { recursive: true });
            writeFileSync(stateFile, JSON.stringify(states, null, 2));
          },
        },
        now: () => new Date(),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      },
      { articleId: article.id, version: article.version, bodySha256: article.bodySha256 },
    );
    console.log(`${id}: ${result.how}, HCS ${result.topicId}#${result.sequence}, confirmed`);
  }
  client.close();
}

main().catch((error: unknown) => {
  console.error(safeErrorText(error));
  process.exitCode = 1;
});
