/** R2 key of a version's paid body: one immutable object per (article, version). */
export const bodyKey = (articleId: string, version: number): string => {
  if (!/^[A-Za-z0-9_-]+$/.test(articleId) || !Number.isInteger(version) || version < 1) {
    throw new Error("invalid article id or version for an R2 key");
  }
  return `bodies/${articleId}/v${version}.md`;
};
