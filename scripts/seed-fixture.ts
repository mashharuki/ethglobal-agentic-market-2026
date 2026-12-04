// Puts the two demo articles (docs/demo/articles, T051a) into the LOCAL D1 and R2 as version 1,
// with an HCS reference, so the API, the Postman collection and the seller MCP have articles to
// serve without a public environment (T026).
//
//   node scripts/seed-fixture.ts            apply the D1 migrations, then seed
//   node scripts/seed-fixture.ts --dry-run  parse and print what would be written; touch nothing
//
// Local only: every wrangler call below passes --local, and there is no flag for the public
// environment. Seeding again resets these two articles (and any orders for them), so editing an
// article body and re-running keeps the stored hash and the body in step.
//
// The HCS reference is a FIXTURE, not a record on Hedera. The public environment gets real
// versions from `publish-version` (T056) and T043.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../packages/shared/src/hash.ts";
import {
  type VerificationConditions,
  VerificationConditionsSchema,
} from "../packages/shared/src/schemas.ts";
import { bodyKey } from "../packages/shared/src/storage-key.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const articlesDir = join(root, "docs/demo/articles");
const ARTICLE_FILES = [
  "article-1-cancel-nopermission.md",
  "article-2-approve-beforereleasetime.md",
];
const BUCKET = "fetchdog-bodies";
const DATABASE = "fetchdog";

const FIXTURE_AUTHOR = {
  id: "fixture-author",
  sellerEnsName: "author.fixture-fetchdog.eth",
  payToAccountId: "0.0.1001",
};
const FIXTURE_HCS_TOPIC = "0.0.1002";
const FIXTURE_HCS_SECONDS = 1796400000;

interface ParsedArticle {
  id: string;
  version: number;
  title: string;
  conditions: VerificationConditions;
  priceAtomic: string;
  body: string;
}

const PREVIEW_HEADING = "## 無料プレビュー";
const BODY_HEADING = "## 有料本文";

/** The text after "- <label>：" on the preview bullet, or an error naming the missing label. */
function bulletValue(preview: string, label: string): string {
  const line = preview.split("\n").find((l) => l.startsWith(`- ${label}：`));
  if (line === undefined) throw new Error(`preview bullet "${label}" not found`);
  return line.slice(`- ${label}：`.length).trim();
}

/** The indented "  - ..." lines that follow the "- **対象外**：" bullet. */
function exclusions(preview: string): string[] {
  const lines = preview.split("\n");
  const start = lines.findIndex((l) => l.startsWith("- **対象外**："));
  if (start === -1) throw new Error('preview bullet "対象外" not found');
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith("  - ")) break;
    items.push(line.slice("  - ".length).trim());
  }
  return items;
}

/** "0.01" test USDC -> "10000" atomic units (6 decimals), without floating point. */
function toAtomic(price: string): string {
  const match = /^(\d+)(?:\.(\d{1,6}))?\s*テスト\s*USDC$/.exec(price);
  if (match === null) throw new Error(`unrecognized price: ${price}`);
  const atomic = `${match[1]}${(match[2] ?? "").padEnd(6, "0")}`.replace(/^0+(?=\d)/, "");
  return atomic;
}

function parseArticle(file: string, markdown: string): ParsedArticle {
  const headingAt = markdown.indexOf(`\n${PREVIEW_HEADING}\n`);
  const bodyAt = markdown.indexOf(`\n${BODY_HEADING}\n`);
  if (headingAt === -1 || bodyAt === -1 || bodyAt < headingAt) {
    throw new Error(`${file}: needs "${PREVIEW_HEADING}" then "${BODY_HEADING}"`);
  }
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim();
  if (title === undefined) throw new Error(`${file}: no "# title" line`);
  const preview = markdown.slice(headingAt, bodyAt);
  const body = `${markdown.slice(bodyAt + `\n${BODY_HEADING}\n`.length).trim()}\n`;

  const sdkLine = bulletValue(preview, "対象 SDK");
  const sdk = /`([^`]+)`/.exec(sdkLine)?.[1];
  const sdkVersion = /`[^`]+`\s*(\d+\.\d+\.\d+)/.exec(sdkLine)?.[1];
  if (sdk === undefined || sdkVersion === undefined) {
    throw new Error(`${file}: cannot read the SDK and its version from "${sdkLine}"`);
  }
  const version = Number(bulletValue(preview, "記事の版"));
  if (!Number.isInteger(version) || version < 1) throw new Error(`${file}: bad 記事の版`);

  return {
    id: basename(file, ".md"),
    version,
    title,
    conditions: VerificationConditionsSchema.parse({
      sdk,
      sdkVersion,
      environment: bulletValue(preview, "環境"),
      operation: bulletValue(preview, "対象の操作"),
      evidenceKinds: bulletValue(preview, "証拠の種類").split("と、"),
      exclusions: exclusions(preview),
    }),
    priceAtomic: toAtomic(bulletValue(preview, "価格")),
    body,
  };
}

// wrangler d1 execute takes no bind parameters, so the statements are built from literals. The
// values come from this repo's own fixture files and the constants above, never from a request;
// strings are quoted by sqlText and numbers are checked integers.
function sqlText(value: string): string {
  if (value.includes("\0")) throw new Error("NUL in an SQL text value");
  return `'${value.replaceAll("'", "''")}'`;
}

function sqlInt(value: number): string {
  if (!Number.isInteger(value)) throw new Error(`not an integer: ${value}`);
  return String(value);
}

interface Seeded extends ParsedArticle {
  bodySha256: string;
  r2Key: string;
  hcsSequence: number;
  hcsConsensusTimestamp: string;
}

function buildSql(articles: Seeded[], now: string): string {
  const ids = articles.map((a) => sqlText(a.id)).join(", ");
  const author = FIXTURE_AUTHOR;
  const statements = [
    `DELETE FROM entitlements WHERE article_id IN (${ids});`,
    `DELETE FROM redeem_challenges WHERE article_id IN (${ids});`,
    `DELETE FROM orders WHERE article_id IN (${ids});`,
    `DELETE FROM article_versions WHERE article_id IN (${ids});`,
    `DELETE FROM articles WHERE id IN (${ids});`,
    `INSERT INTO authors (id, seller_ens_name, pay_to_account_id, usdc_associated, usdc_checked_at)
     VALUES (${sqlText(author.id)}, ${sqlText(author.sellerEnsName)}, ${sqlText(author.payToAccountId)}, 1, ${sqlText(now)})
     ON CONFLICT (id) DO UPDATE SET seller_ens_name = excluded.seller_ens_name,
       pay_to_account_id = excluded.pay_to_account_id, usdc_associated = 1,
       usdc_checked_at = excluded.usdc_checked_at;`,
  ];
  for (const a of articles) {
    statements.push(
      `INSERT INTO articles (id, author_id, status) VALUES (${sqlText(a.id)}, ${sqlText(author.id)}, 'published');`,
      `INSERT INTO article_versions
         (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key,
          hcs_topic_id, hcs_sequence, hcs_consensus_timestamp, hcs_submit_tx_id, state)
       VALUES (${sqlText(a.id)}, ${sqlInt(a.version)}, ${sqlText(a.title)},
         ${sqlText(JSON.stringify(a.conditions))}, ${sqlText(a.priceAtomic)}, ${sqlText(a.bodySha256)},
         ${sqlText(a.r2Key)}, ${sqlText(FIXTURE_HCS_TOPIC)}, ${sqlInt(a.hcsSequence)},
         ${sqlText(a.hcsConsensusTimestamp)},
         ${sqlText(`${author.payToAccountId}@${a.hcsConsensusTimestamp}`)}, 'sellable');`,
    );
  }
  return `${statements.join("\n")}\n`;
}

async function load(): Promise<Seeded[]> {
  const articles: Seeded[] = [];
  for (const [index, file] of ARTICLE_FILES.entries()) {
    const parsed = parseArticle(file, readFileSync(join(articlesDir, file), "utf8"));
    const sequence = index + 1;
    articles.push({
      ...parsed,
      bodySha256: await sha256Hex(parsed.body),
      r2Key: bodyKey(parsed.id, parsed.version),
      hcsSequence: sequence,
      hcsConsensusTimestamp: `${FIXTURE_HCS_SECONDS}.${String(sequence).padStart(9, "0")}`,
    });
  }
  return articles;
}

function wrangler(args: string[]): void {
  const result = spawnSync("pnpm", ["--filter", "@fetchdog/api", "exec", "wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `wrangler ${args.slice(0, 3).join(" ")} failed:\n${result.stdout}${result.stderr}`,
    );
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const articles = await load();
  const sql = buildSql(articles, new Date().toISOString());

  for (const a of articles) {
    console.log(
      `${a.id} v${a.version}: price ${a.priceAtomic}, sha256 ${a.bodySha256}, R2 ${a.r2Key}, ` +
        `HCS ${FIXTURE_HCS_TOPIC}#${a.hcsSequence} (fixture)`,
    );
  }
  if (dryRun) {
    console.log(`\n--dry-run: nothing written. D1 statements:\n${sql}`);
    return;
  }

  const work = mkdtempSync(join(tmpdir(), "seed-fixture-"));
  try {
    wrangler(["d1", "migrations", "apply", DATABASE, "--local"]);
    const sqlFile = join(work, "seed.sql");
    writeFileSync(sqlFile, sql);
    wrangler(["d1", "execute", DATABASE, "--local", "--file", sqlFile]);
    for (const a of articles) {
      const bodyFile = join(work, `${a.id}.md`);
      writeFileSync(bodyFile, a.body);
      wrangler([
        "r2",
        "object",
        "put",
        `${BUCKET}/${a.r2Key}`,
        "--local",
        "--file",
        bodyFile,
        "--content-type",
        "text/markdown; charset=utf-8",
      ]);
    }
    console.log(`seeded ${articles.length} article versions into the local D1 and R2`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
