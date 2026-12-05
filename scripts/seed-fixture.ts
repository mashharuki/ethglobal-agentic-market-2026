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

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BUCKET,
  DATABASE,
  type LoadedArticle,
  loadArticles,
  sqlInt,
  sqlText,
  wrangler,
} from "./lib/articles.ts";

const FIXTURE_AUTHOR = {
  id: "fixture-author",
  sellerEnsName: "author.fixture-fetchdog.eth",
  payToAccountId: "0.0.1001",
};
const FIXTURE_HCS_TOPIC = "0.0.1002";
const FIXTURE_HCS_SECONDS = 1796400000;

interface Seeded extends LoadedArticle {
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
  return (await loadArticles()).map((article, index) => ({
    ...article,
    hcsSequence: index + 1,
    hcsConsensusTimestamp: `${FIXTURE_HCS_SECONDS}.${String(index + 1).padStart(9, "0")}`,
  }));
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
