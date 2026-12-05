import { z } from "zod";
import { type ArticlePreview, ArticlePreviewSchema } from "../schemas.ts";

// The buyer's view of the FetchDog API. Only searches and public information go out: never the
// developer's code or error text (FR-008). A bare `fetch` is wrapped so it is never called as a
// method of this object.

export interface ApiClient {
  searchArticles(query: string): Promise<ArticlePreview[]>;
  getPreview(articleId: string, version: number): Promise<ArticlePreview | null>;
  /** GET content without a payment: the API answers 402 with an order-bound quote. */
  requestQuote(articleId: string, version: number, buyer: string): Promise<Response>;
  /** Asks for a one-time challenge to redeem an earlier purchase of this version. */
  requestChallenge(articleId: string, version: number, transactionId: string): Promise<Response>;
  /** Redeems a purchase: the transaction, the key and a signature over the challenge text. */
  redeem(body: {
    nonce: string;
    transactionId: string;
    publicKey: string;
    signature: string;
  }): Promise<Response>;
  /** GET content with a signed payment for an order. */
  pay(
    articleId: string,
    version: number,
    buyer: string,
    orderId: string,
    signatureHeaders: Record<string, string>,
  ): Promise<Response>;
}

export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = fetch): ApiClient {
  const base = baseUrl.replace(/\/+$/, "");
  const call = (path: string, headers: Record<string, string> = {}) =>
    fetchImpl(`${base}${path}`, { headers });
  const contentPath = (id: string, version: number) =>
    `/api/articles/${encodeURIComponent(id)}/versions/${version}/content`;
  const postJson = (path: string, body: unknown) =>
    fetchImpl(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return {
    requestChallenge: (articleId, version, transactionId) =>
      postJson("/api/redeem/challenge", { articleId, version, transactionId }),
    redeem: (body) => postJson("/api/redeem", body),
    async searchArticles(query) {
      const response = await call(`/api/articles?format=all&q=${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error(`search failed (${response.status})`);
      return z.array(ArticlePreviewSchema).parse(await response.json());
    },
    async getPreview(articleId, version) {
      const response = await call(
        `/api/articles/${encodeURIComponent(articleId)}/versions/${version}`,
      );
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`preview failed (${response.status})`);
      return ArticlePreviewSchema.parse(await response.json());
    },
    requestQuote: (articleId, version, buyer) =>
      call(contentPath(articleId, version), { "X-Buyer-Account": buyer }),
    pay: (articleId, version, buyer, orderId, signatureHeaders) =>
      call(contentPath(articleId, version), {
        "X-Buyer-Account": buyer,
        "X-Order-Id": orderId,
        ...signatureHeaders,
      }),
  };
}
