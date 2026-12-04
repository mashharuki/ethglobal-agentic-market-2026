import { describe, expect, it } from "vitest";
import { checkCitation, extractQuotableLine } from "../../../apps/buyer-mcp/src/tools/citation";
import { sha256Hex } from "../../../packages/shared/src/index";

const QUOTE = "権限の追加は上書きではない。同じ関数を足しても権限は変わらず、取引は成功に見える。";
const BODY = `### 起きたこと

持ち主として取り消そうとして \`NoPermission\` になった。

### 引用できる一行

> ${QUOTE}外す→付け直すを1つの設定で行い、設定後に読み戻して確かめる。

### 確かめたこと

- 確かめた：上の手順で成功に変わった
`;

describe("checkCitation (FR-014, SC-003)", () => {
  it("accepts a line that exists in the received body when the hash matches the record", async () => {
    const result = await checkCitation({
      markdown: BODY,
      expectedSha256: await sha256Hex(BODY),
      quote: QUOTE,
    });
    expect(result).toEqual({ ok: true });
  });

  it("ignores a blockquote marker and surrounding spaces in the quote", async () => {
    const result = await checkCitation({
      markdown: BODY,
      expectedSha256: await sha256Hex(BODY),
      quote: `>  ${QUOTE}  `,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects a quote that is not in the body", async () => {
    const result = await checkCitation({
      markdown: BODY,
      expectedSha256: await sha256Hex(BODY),
      quote: "権限は上書きされるので、同じ関数を足せば必ず直る。",
    });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("rejects a quote that is stitched together from two different lines", async () => {
    const result = await checkCitation({
      markdown: BODY,
      expectedSha256: await sha256Hex(BODY),
      quote:
        "持ち主として取り消そうとして `NoPermission` になった。 確かめた：上の手順で成功に変わった",
    });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("rejects a body whose hash differs from the version record, even if the line is in it", async () => {
    const result = await checkCitation({
      markdown: BODY,
      expectedSha256: await sha256Hex(`${BODY} edited`),
      quote: QUOTE,
    });
    expect(result).toEqual({ ok: false, reason: "hash_mismatch" });
  });

  it("rejects an empty or very short quote, which would match almost anything", async () => {
    const expectedSha256 = await sha256Hex(BODY);
    expect(await checkCitation({ markdown: BODY, expectedSha256, quote: "  " })).toEqual({
      ok: false,
      reason: "too_short",
    });
    expect(await checkCitation({ markdown: BODY, expectedSha256, quote: "は" })).toEqual({
      ok: false,
      reason: "too_short",
    });
  });
});

describe("extractQuotableLine", () => {
  it("returns the text of the blockquote under the quotable-line heading", () => {
    expect(extractQuotableLine(BODY)).toBe(
      `${QUOTE}外す→付け直すを1つの設定で行い、設定後に読み戻して確かめる。`,
    );
  });

  it("returns null when the body has no such section", () => {
    expect(extractQuotableLine("# title\n\nno quote here\n")).toBeNull();
  });
});

describe("checkCitation spacing", () => {
  it("treats runs of spaces inside a line as one space", async () => {
    const body = "Call  cancelTimeLockExecution   with the txId   before release.\n";
    const result = await checkCitation({
      markdown: body,
      expectedSha256: await sha256Hex(body),
      quote: "Call cancelTimeLockExecution with the txId before release.",
    });
    expect(result.ok).toBe(true);
  });
});
