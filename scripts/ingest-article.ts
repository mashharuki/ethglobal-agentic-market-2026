// Puts the demo articles into the PUBLIC (remote) D1 and R2 as version 1 in the `stored` state:
// not sellable until its HCS record is confirmed (T043, FR-004). Run `publish-version` next.
//
//   node scripts/ingest-article.ts            show what would be written (nothing is sent)
//   node scripts/ingest-article.ts --execute  write to the remote database and bucket
//
// Safe to repeat: a version that is already stored with the same hash is skipped, and a version
// stored with a different hash stops the script (versions never change, FR-005).
// Uses the wrangler login of this machine; no key or secret is read or printed.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUCKET, DATABASE, loadArticles, sqlInt, sqlText, wrangler } from "./lib/articles.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
};

const AUTHOR_ID = flag("author-id", "author-alice");
const SELLER_ENS = flag("seller-ens", "alice.fetchdog.eth");
const PAY_TO = flag("pay-to-account", "0.0.11723619");

interface StoredRow {
  article_id: string;
  version: number;
  body_sha256: string;
  state: string;
}

/** What the remote database already holds, from `d1 execute --json`. */
function storedVersions(): StoredRow[] {
  const out = wrangler([
    "d1",
    "execute",
    DATABASE,
    "--remote",
    "--json",
    "--command",
    "SELECT article_id, version, body_sha256, state FROM article_versions",
  ]);
  const start = out.indexOf("[");
  const parsed: unknown = JSON.parse(out.slice(start));
  const first = Array.isArray(parsed)
    ? (parsed[0] as { results?: StoredRow[] } | undefined)
    : undefined;
  return first?.results ?? [];
}

async function main(): Promise<void> {
  const execute = args.includes("--execute");
  if (!/^\d+\.\d+\.\d+$/.test(PAY_TO))
    throw new Error("--pay-to-account must be a Hedera account id");
  const articles = await loadArticles();
  const existing = storedVersions();
  const todo = [];
  for (const a of articles) {
    const row = existing.find((r) => r.article_id === a.id && r.version === a.version);
    if (row === undefined) {
      todo.push(a);
      console.log(`${a.id} v${a.version}: new (price ${a.priceAtomic}, sha256 ${a.bodySha256})`);
    } else if (row.body_sha256 === a.bodySha256) {
      console.log(`${a.id} v${a.version}: already stored (${row.state}), skipped`);
    } else {
      throw new Error(
        `${a.id} v${a.version} is stored with a different hash; versions never change. Publish a new version instead.`,
      );
    }
  }
  if (todo.length === 0) return console.log("nothing to do");
  if (!execute) return console.log("plan only: nothing was written (use --execute)");

  const work = mkdtempSync(join(tmpdir(), "ingest-article-"));
  try {
    for (const a of todo) {
      const bodyFile = join(work, `${a.id}.md`);
      writeFileSync(bodyFile, a.body);
      wrangler([
        "r2",
        "object",
        "put",
        `${BUCKET}/${a.r2Key}`,
        "--remote",
        "--file",
        bodyFile,
        "--content-type",
        "text/markdown; charset=utf-8",
      ]);
      console.log(`  R2: ${a.r2Key}`);
    }
    const statements = [
      `INSERT OR IGNORE INTO authors (id, seller_ens_name, pay_to_account_id, usdc_associated)
       VALUES (${sqlText(AUTHOR_ID)}, ${sqlText(SELLER_ENS)}, ${sqlText(PAY_TO)}, 0);`,
      ...todo.flatMap((a) => [
        `INSERT OR IGNORE INTO articles (id, author_id, status)
         VALUES (${sqlText(a.id)}, ${sqlText(AUTHOR_ID)}, 'published');`,
        `INSERT OR IGNORE INTO article_versions
           (article_id, version, title, preview_json, price_atomic, body_sha256, body_r2_key, state)
         VALUES (${sqlText(a.id)}, ${sqlInt(a.version)}, ${sqlText(a.title)},
           ${sqlText(JSON.stringify(a.conditions))}, ${sqlText(a.priceAtomic)},
           ${sqlText(a.bodySha256)}, ${sqlText(a.r2Key)}, 'stored');`,
      ]),
    ];
    const sqlFile = join(work, "ingest.sql");
    writeFileSync(sqlFile, `${statements.join("\n")}\n`);
    wrangler(["d1", "execute", DATABASE, "--remote", "--file", sqlFile]);
    console.log(
      `stored ${todo.length} version(s). Next: node scripts/publish-version.ts --execute`,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
