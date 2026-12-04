// Private R2 storage for paid article bodies: one immutable object per (article, version).

export const bodyKey = (articleId: string, version: number): string => {
  if (!/^[A-Za-z0-9_-]+$/.test(articleId) || !Number.isInteger(version) || version < 1) {
    throw new Error("invalid article id or version for an R2 key");
  }
  return `bodies/${articleId}/v${version}.md`;
};

/** SHA-256 of the UTF-8 bytes of the body, as lowercase hex (the value recorded on HCS). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Stores a version's body. Refuses to overwrite: versions are immutable. */
export async function putBody(
  bucket: R2Bucket,
  articleId: string,
  version: number,
  markdown: string,
): Promise<{ key: string; sha256: string }> {
  const key = bodyKey(articleId, version);
  const stored = await bucket.put(key, markdown, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "text/markdown; charset=utf-8" },
  });
  if (stored === null) throw new Error("version body already exists");
  return { key, sha256: await sha256Hex(markdown) };
}

/** Reads a version's body and checks it still matches the recorded hash. */
export async function getBody(
  bucket: R2Bucket,
  key: string,
  expectedSha256: string,
): Promise<string | null> {
  const object = await bucket.get(key);
  if (object === null) return null;
  const text = await object.text();
  if ((await sha256Hex(text)) !== expectedSha256) throw new Error("stored body hash mismatch");
  return text;
}
