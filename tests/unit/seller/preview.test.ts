import { describe, expect, it } from "vitest";
import { getPreviewTool, getQuoteTool } from "../../../apps/seller-mcp/src/tools/preview";
import type { Preview } from "../../../packages/shared/src/index";

const preview: Preview = {
  id: "a1",
  version: 1,
  title: "t",
  sellerEnsName: "alice.fetchdog.example.eth",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: ["試算の失敗理由"],
    exclusions: ["ビルドの失敗"],
  },
  priceAtomic: "10000",
  bodySha256: "a".repeat(64),
  hcs: { topicId: "0.0.1002", sequence: 1 },
};
const api =
  (status = 200) =>
  async (url: string) =>
    url.endsWith("/versions/1") && status === 200
      ? Response.json(preview)
      : Response.json({ error: "x" }, { status: status === 200 ? 404 : status });
const base = "https://api.example/";

describe("get_preview / get_quote (public information only, FR-021 / FR-022)", () => {
  it("returns the public preview of a version", async () => {
    expect(
      await getPreviewTool({ apiBaseUrl: base, fetch: api() }, { articleId: "a1", version: 1 }),
    ).toEqual({ found: true, preview });
  });

  it("says when a version does not exist instead of inventing one", async () => {
    expect(
      await getPreviewTool({ apiBaseUrl: base, fetch: api() }, { articleId: "a1", version: 2 }),
    ).toEqual({ found: false });
  });

  it("builds a quote with the price and the paid content URL, without taking payment", async () => {
    const quote = await getQuoteTool(
      { apiBaseUrl: base, fetch: api() },
      { articleId: "a1", version: 1 },
    );
    expect(quote).toEqual({
      found: true,
      quote: {
        articleId: "a1",
        version: 1,
        priceAtomic: "10000",
        contentUrl: "https://api.example/api/articles/a1/versions/1/content",
      },
    });
  });

  it("fails loudly when the API is unavailable", async () => {
    await expect(
      getPreviewTool({ apiBaseUrl: base, fetch: api(503) }, { articleId: "a1", version: 1 }),
    ).rejects.toThrow();
  });
});
