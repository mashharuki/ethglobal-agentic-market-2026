import { type ArticlePreview, ArticlePreviewSchema } from "@fetchdog/shared";

// The seller agent's read-only tools. They only read public previews from the API; there is no
// wallet, no signing and no budget here (FR-022).

export interface PreviewDeps {
  apiBaseUrl: string;
  fetch: (url: string) => Promise<Response>;
}

export async function getPreviewTool(
  deps: PreviewDeps,
  input: { articleId: string; version?: number },
): Promise<{ found: true; preview: ArticlePreview } | { found: false }> {
  const version = input.version ?? 1;
  const response = await deps.fetch(
    `${deps.apiBaseUrl.replace(/\/+$/, "")}/api/articles/${encodeURIComponent(input.articleId)}/versions/${version}`,
  );
  if (response.status === 404) return { found: false };
  if (!response.ok) throw new Error(`the API answered ${response.status}`);
  return { found: true, preview: ArticlePreviewSchema.parse(await response.json()) };
}

export async function getQuoteTool(
  deps: PreviewDeps,
  input: { articleId: string; version: number },
): Promise<
  | {
      found: true;
      quote: { articleId: string; version: number; priceAtomic: string; contentUrl: string };
    }
  | { found: false }
> {
  const result = await getPreviewTool(deps, input);
  if (!result.found) return { found: false };
  return {
    found: true,
    quote: {
      articleId: result.preview.id,
      version: result.preview.version,
      priceAtomic: result.preview.priceAtomic,
      contentUrl: `${deps.apiBaseUrl.replace(/\/+$/, "")}/api/articles/${encodeURIComponent(result.preview.id)}/versions/${result.preview.version}/content`,
    },
  };
}
