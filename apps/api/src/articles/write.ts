import type { Manuscript } from "@fetchdog/shared";
import {
  getArticleOwner,
  getAuthor,
  insertArticleWithVersion,
  insertVersion,
  latestVersionNumber,
  setArticleStatus,
} from "../storage/d1";
import { putBody } from "../storage/r2";

// Posting, revising and unlisting (FR-001, FR-005). A version is written once and never changed:
// a revision is a new version, and unlisting only hides the article from search and new sales, so
// versions that buyers own stay (data-model "ArticleVersion").

/** The paid body is Markdown; this bounds what one post may store. */
const MAX_BODY_BYTES = 500_000;

export type WriteOutcome =
  | { kind: "ok"; id: string; version: number; bodySha256: string }
  | { kind: "author_not_registered" }
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "too_large" }
  | { kind: "conflict" };

export interface WriteDeps {
  db: D1Database;
  bodies: R2Bucket;
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

const versionRow = (
  articleId: string,
  version: number,
  m: Manuscript,
  key: string,
  sha: string,
) => ({
  articleId,
  version,
  title: m.title,
  previewJson: JSON.stringify("conditions" in m ? m.conditions : m.publicPreview),
  priceAtomic: m.priceAtomic,
  bodySha256: sha,
  bodyR2Key: key,
});

const isUniqueViolation = (error: unknown) =>
  error instanceof Error && /UNIQUE constraint failed|PRIMARY KEY/.test(error.message);

export async function createArticle(
  deps: WriteDeps,
  input: { authorId: string; manuscript: Manuscript },
): Promise<WriteOutcome> {
  if (byteLength(input.manuscript.markdown) > MAX_BODY_BYTES) return { kind: "too_large" };
  if ((await getAuthor(deps.db, input.authorId)) === null) return { kind: "author_not_registered" };
  const id = crypto.randomUUID();
  const stored = await putBody(deps.bodies, id, 1, input.manuscript.markdown);
  await insertArticleWithVersion(
    deps.db,
    { id, authorId: input.authorId },
    versionRow(id, 1, input.manuscript, stored.key, stored.sha256),
  );
  return { kind: "ok", id, version: 1, bodySha256: stored.sha256 };
}

export async function createRevision(
  deps: WriteDeps,
  input: { authorId: string; articleId: string; manuscript: Manuscript },
): Promise<WriteOutcome> {
  const owner = await getArticleOwner(deps.db, input.articleId);
  if (owner === null) return { kind: "not_found" };
  if (owner.authorId !== input.authorId) return { kind: "forbidden" };
  if (byteLength(input.manuscript.markdown) > MAX_BODY_BYTES) return { kind: "too_large" };
  const version = (await latestVersionNumber(deps.db, input.articleId)) + 1;
  try {
    const stored = await putBody(deps.bodies, input.articleId, version, input.manuscript.markdown);
    await insertVersion(
      deps.db,
      versionRow(input.articleId, version, input.manuscript, stored.key, stored.sha256),
    );
    // A revision of an unlisted article does not bring it back by itself.
    return { kind: "ok", id: input.articleId, version, bodySha256: stored.sha256 };
  } catch (error) {
    // Two revisions at once: one of them finds the version number taken.
    if (
      isUniqueViolation(error) ||
      (error instanceof Error && error.message === "version body already exists")
    ) {
      return { kind: "conflict" };
    }
    throw error;
  }
}

export async function unlistArticle(
  deps: WriteDeps,
  input: { authorId: string; articleId: string },
): Promise<"ok" | "not_found" | "forbidden"> {
  const owner = await getArticleOwner(deps.db, input.articleId);
  if (owner === null) return "not_found";
  if (owner.authorId !== input.authorId) return "forbidden";
  await setArticleStatus(deps.db, input.articleId, "unlisted");
  return "ok";
}
