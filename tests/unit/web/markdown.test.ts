import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "../../../apps/web/src/markdown/parse";

// The Markdown parser behind the editor's preview. It must read the common syntax, and it must never
// turn dangerous text into a link or an element.

describe("parseMarkdown", () => {
  it("reads headings, paragraphs and a rule", () => {
    expect(parseMarkdown("## 概要\n\n一行目\n二行目\n\n---")).toEqual([
      { t: "heading", level: 2, c: [{ t: "text", v: "概要" }] },
      { t: "paragraph", c: [{ t: "text", v: "一行目 二行目" }] },
      { t: "hr" },
    ]);
  });

  it("keeps a fenced block as it is, even when it looks like Markdown", () => {
    const [block] = parseMarkdown("```ts\n# not a heading\nconst a = **1**;\n```");
    expect(block).toEqual({ t: "code", lang: "ts", v: "# not a heading\nconst a = **1**;" });
  });

  it("runs an unclosed fence to the end", () => {
    expect(parseMarkdown("```bash\nls")).toEqual([{ t: "code", lang: "bash", v: "ls" }]);
  });

  it("reads nested lists and ordered lists", () => {
    const [list] = parseMarkdown("- a\n  - b\n- c");
    expect(list).toMatchObject({ t: "list", ordered: false });
    if (list?.t !== "list") throw new Error("not a list");
    expect(list.items).toHaveLength(2);
    expect(list.items[0]?.[1]).toMatchObject({ t: "list" });
    expect(parseMarkdown("1. x\n2. y")[0]).toMatchObject({ t: "list", ordered: true });
  });

  it("reads a table", () => {
    const [table] = parseMarkdown("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(table).toMatchObject({ t: "table" });
    if (table?.t !== "table") throw new Error("not a table");
    expect(table.head).toHaveLength(2);
    expect(table.rows).toHaveLength(1);
  });

  it("reads a quote and a note block", () => {
    expect(parseMarkdown("> 引用")[0]).toMatchObject({ t: "quote" });
    expect(parseMarkdown(":::note\n中身\n:::")[0]).toMatchObject({ t: "note" });
  });

  it("ignores lines that are only <br/> or a comment", () => {
    expect(parseMarkdown("<br/>\n<!-- memo -->\n")).toEqual([]);
  });
});

describe("parseInline", () => {
  it("reads code, bold, italic and strikethrough", () => {
    expect(parseInline("a `b` **c** *d* ~~e~~")).toEqual([
      { t: "text", v: "a " },
      { t: "code", v: "b" },
      { t: "text", v: " " },
      { t: "strong", c: [{ t: "text", v: "c" }] },
      { t: "text", v: " " },
      { t: "em", c: [{ t: "text", v: "d" }] },
      { t: "text", v: " " },
      { t: "del", c: [{ t: "text", v: "e" }] },
    ]);
  });

  it("makes links and images from http(s) addresses only", () => {
    expect(parseInline("[x](https://example.com)")).toEqual([
      { t: "link", href: "https://example.com", c: [{ t: "text", v: "x" }] },
    ]);
    expect(parseInline("![alt](https://example.com/a.png)")).toEqual([
      { t: "image", src: "https://example.com/a.png", alt: "alt" },
    ]);
  });

  it("does not turn a javascript: or data: address into a link or an image", () => {
    for (const text of [
      "[x](javascript:alert(1))",
      "![x](javascript:alert(1))",
      "[x](data:text/html;base64,AAAA)",
      "[x](vbscript:msgbox)",
    ]) {
      const nodes = parseInline(text);
      expect(
        nodes.some((n) => n.t === "link" || n.t === "image"),
        text,
      ).toBe(false);
    }
  });

  it("leaves HTML as plain text", () => {
    expect(parseInline("<script>alert(1)</script>")).toEqual([
      { t: "text", v: "<script>alert(1)</script>" },
    ]);
    expect(parseInline('<img src=x onerror="alert(1)">').every((n) => n.t === "text")).toBe(true);
  });

  it("links a bare address without the punctuation after it", () => {
    expect(parseInline("見て https://example.com/a。")).toEqual([
      { t: "text", v: "見て " },
      { t: "link", href: "https://example.com/a", c: [{ t: "text", v: "https://example.com/a" }] },
      { t: "text", v: "。" },
    ]);
  });
});
