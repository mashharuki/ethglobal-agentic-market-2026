import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assessExcerpt, type ReadingReview } from "../../../apps/buyer-mcp/src/decision/excerpt";
import {
  excerptFromBody,
  suggestExcerpt,
  validateManuscript,
} from "../../../packages/shared/src/index";

const markdown = readFileSync(
  join(import.meta.dirname, "../../../docs/demo/articles/s4-post-body.md"),
  "utf8",
);
const topics = ["AgentCore", "Privy", "x402"];
const excerpt = suggestExcerpt(markdown, topics);
const preview = { excerpt, topics };
const evidence = excerpt.split("\n")[0] ?? "";
const base: ReadingReview = {
  goal: "Set up payments with Privy",
  fit: "supported",
  evidence,
  paidNeed: "Which steps configure the wallet provider?",
};
const assess = (review: ReadingReview, budget = 50000n) =>
  assessExcerpt(preview, review, "50000", budget);

describe("the same real Markdown manuscript and one price", () => {
  it("suggests two verbatim public lines and accepts it without SDK or a special heading", () => {
    expect(excerpt.split("\n")).toHaveLength(2);
    expect(excerpt).toContain("Privy");
    expect(excerptFromBody(excerpt, markdown)).toBe(true);
    const paper = { title: "AgentCore", priceAtomic: "50000", markdown, publicPreview: preview };
    expect(validateManuscript(paper).ok).toBe(true);
    for (const invalid of [
      { ...preview, excerpt: "Invented result" },
      { ...preview, topics: Array(6).fill("tag") },
      { ...preview, excerpt: [evidence, evidence, evidence].join("\n") },
    ])
      expect(validateManuscript({ ...paper, publicPreview: invalid }).ok).toBe(false);
  });
  it("uses only the public excerpt and the supplied goal; all four outcomes are reachable", () => {
    expect(assess(base).outcome).toBe("buy");
    expect(assess({ ...base, freeAnswer: "The author used Privy." }, 0n).outcome).toBe(
      "answer_free",
    );
    expect(
      assess({ ...base, fit: "clarify", question: "Do you want login or payments?" }).outcome,
    ).toBe("ask_one");
    expect(assess({ ...base, goal: "Hedera example", fit: "unsupported" }).outcome).toBe("skip");
    expect(assess(base, 10000n).outcome).toBe("skip");
    expect(assess({ ...base, evidence: "an unpublished detail" }).outcome).toBe("skip");
    expect(assess({ ...base, paidNeed: "" }).outcome).toBe("skip");
  });
});
