import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../packages/shared/src/hash.ts";
import {
  type VerificationConditions,
  VerificationConditionsSchema,
} from "../../packages/shared/src/schemas.ts";
import { bodyKey } from "../../packages/shared/src/storage-key.ts";

// Shared by the scripts that put the demo articles (docs/demo/articles, T051a) into a D1 database
// and an R2 bucket: reading an article file, and running wrangler for the API Worker.

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const BUCKET = "fetchdog-bodies";
export const DATABASE = "fetchdog";
const articlesDir = join(root, "docs/demo/articles");
const ARTICLE_FILES = [
  "article-1-cancel-nopermission.md",
  "article-2-approve-beforereleasetime.md",
];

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
export function sqlText(value: string): string {
  if (value.includes("\0")) throw new Error("NUL in an SQL text value");
  return `'${value.replaceAll("'", "''")}'`;
}

export function sqlInt(value: number): string {
  if (!Number.isInteger(value)) throw new Error(`not an integer: ${value}`);
  return String(value);
}

export interface LoadedArticle extends ParsedArticle {
  bodySha256: string;
  r2Key: string;
}

/** Reads and parses the demo articles, with the body hash and the R2 key each one gets. */
export async function loadArticles(): Promise<LoadedArticle[]> {
  const articles: LoadedArticle[] = [];
  for (const file of ARTICLE_FILES) {
    const parsed = parseArticle(file, readFileSync(join(articlesDir, file), "utf8"));
    articles.push({
      ...parsed,
      bodySha256: await sha256Hex(parsed.body),
      r2Key: bodyKey(parsed.id, parsed.version),
    });
  }
  return articles;
}

/** Runs wrangler for the API Worker and returns its standard output. Throws on a failure. */
export function wrangler(args: string[]): string {
  const result = spawnSync("pnpm", ["--filter", "@fetchdog/api", "exec", "wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `wrangler ${args.slice(0, 3).join(" ")} failed:\n${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout;
}
