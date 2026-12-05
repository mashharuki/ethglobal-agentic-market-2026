// A small, safe Markdown parser for the editor's preview and for reading a bought article. It turns
// text into a tree; nothing here builds HTML, so nothing can be injected. Only the common syntax is
// handled (headings, paragraphs, lists, quotes, fenced code, tables, rules, notes, and inline code,
// bold, italic, strikethrough, links and images). Links and images must be http(s) (or a #anchor).

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "em"; c: Inline[] }
  | { t: "del"; c: Inline[] }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "image"; src: string; alt: string }
  | { t: "br" };

export type Block =
  | { t: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; c: Inline[] }
  | { t: "paragraph"; c: Inline[] }
  | { t: "code"; lang: string; v: string }
  | { t: "quote"; c: Block[] }
  | { t: "list"; ordered: boolean; items: Block[][] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "hr" }
  | { t: "note"; c: Block[] };

const isSafeUrl = (url: string): boolean => /^https?:\/\//i.test(url) || url.startsWith("#");

// ---------------------------------------------------------------- inline

const INLINE =
  /`([^`\n]+)`|!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|~~(.+?)~~|\*([^*\n]+)\*|(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])|(https?:\/\/[^\s<>()]+)|<br\s*\/?>/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const pushText = (v: string) => {
    if (v !== "") out.push({ t: "text", v });
  };
  for (const m of text.matchAll(INLINE)) {
    pushText(text.slice(last, m.index));
    last = m.index + m[0].length;
    const [whole, code, alt, src, label, href, strong, del, em1, em2, bare] = m;
    if (code !== undefined) out.push({ t: "code", v: code });
    else if (src !== undefined) {
      out.push(isSafeUrl(src) ? { t: "image", src, alt: alt ?? "" } : { t: "text", v: whole });
    } else if (label !== undefined && href !== undefined) {
      out.push(
        isSafeUrl(href) ? { t: "link", href, c: parseInline(label) } : { t: "text", v: whole },
      );
    } else if (strong !== undefined) out.push({ t: "strong", c: parseInline(strong) });
    else if (del !== undefined) out.push({ t: "del", c: parseInline(del) });
    else if (em1 !== undefined || em2 !== undefined) {
      out.push({ t: "em", c: parseInline(em1 ?? em2 ?? "") });
    } else if (bare !== undefined) {
      const url = bare.replace(/[.,;:!?。、）」]+$/u, "");
      out.push({ t: "link", href: url, c: [{ t: "text", v: url }] });
      pushText(bare.slice(url.length));
    } else out.push({ t: "br" });
  }
  pushText(text.slice(last));
  return out;
}

// ---------------------------------------------------------------- blocks

const FENCE = /^\s*(```+|~~~+)\s*([\w+#.-]*)/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const NOTE_OPEN = /^:::\s*\w*\s*$/;
const BR_LINE = /^\s*<br\s*\/?>\s*$/i;
const COMMENT_LINE = /^\s*<!--.*-->\s*$/;

const indentOf = (line: string): number => line.length - line.trimStart().length;

const splitRow = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

function startsBlock(line: string, next: string | undefined): boolean {
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    HR.test(line) ||
    /^\s*>/.test(line) ||
    LIST_ITEM.test(line) ||
    NOTE_OPEN.test(line) ||
    (line.includes("|") && next !== undefined && TABLE_SEPARATOR.test(next) && next.includes("-"))
  );
}

export function parseMarkdown(source: string): Block[] {
  return parseLines(source.replace(/\r\n?/g, "\n").split("\n"));
}

function parseLines(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const next = lines[i + 1];

    if (line.trim() === "" || BR_LINE.test(line) || COMMENT_LINE.test(line)) {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence !== null) {
      const marker = (fence[1] ?? "```").charAt(0);
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !new RegExp(`^\\s*${marker}{3,}\\s*$`).test(lines[i] ?? "")) {
        body.push(lines[i] ?? "");
        i += 1;
      }
      i += 1; // the closing fence (a fence left open runs to the end)
      blocks.push({ t: "code", lang: fence[2] ?? "", v: body.join("\n") });
      continue;
    }

    if (NOTE_OPEN.test(line)) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && (lines[i] ?? "").trim() !== ":::") {
        body.push(lines[i] ?? "");
        i += 1;
      }
      i += 1;
      blocks.push({ t: "note", c: parseLines(body) });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading !== null) {
      blocks.push({
        t: "heading",
        level: (heading[1] ?? "#").length as 1 | 2 | 3 | 4 | 5 | 6,
        c: parseInline(heading[2] ?? ""),
      });
      i += 1;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ t: "hr" });
      i += 1;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i] ?? "")) {
        body.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ t: "quote", c: parseLines(body) });
      continue;
    }

    if (
      line.includes("|") &&
      next !== undefined &&
      TABLE_SEPARATOR.test(next) &&
      next.includes("-")
    ) {
      const head = splitRow(line).map(parseInline);
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim() !== "") {
        rows.push(splitRow(lines[i] ?? "").map(parseInline));
        i += 1;
      }
      blocks.push({ t: "table", head, rows });
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item !== null) {
      const base = (item[1] ?? "").length;
      const ordered = /^\d/.test(item[2] ?? "");
      const items: Block[][] = [];
      while (i < lines.length) {
        const current = lines[i] ?? "";
        const m = LIST_ITEM.exec(current);
        if (m === null || (m[1] ?? "").length !== base) break;
        const body: string[] = [m[3] ?? ""];
        i += 1;
        // continuation: indented lines (and blank lines between them) belong to this item
        while (i < lines.length) {
          const l = lines[i] ?? "";
          if (l.trim() === "") {
            const after = lines.slice(i + 1).find((x) => x.trim() !== "");
            if (after !== undefined && indentOf(after) > base) {
              body.push("");
              i += 1;
              continue;
            }
            break;
          }
          if (indentOf(l) <= base) break;
          body.push(l);
          i += 1;
        }
        const nested = body.slice(1).filter((l) => l.trim() !== "");
        const cut = nested.length === 0 ? 0 : Math.min(...nested.map(indentOf));
        items.push(
          parseLines([
            body[0] ?? "",
            ...body.slice(1).map((l) => l.slice(Math.min(cut, indentOf(l)))),
          ]),
        );
      }
      blocks.push({ t: "list", ordered, items });
      continue;
    }

    // a paragraph: lines up to a blank line or the start of another block
    const paragraph: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? "";
      if (l.trim() === "" || (paragraph.length > 0 && startsBlock(l, lines[i + 1]))) break;
      paragraph.push(l.trim());
      i += 1;
    }
    blocks.push({ t: "paragraph", c: parseInline(paragraph.join("\n").replace(/\n/g, " ")) });
  }
  return blocks;
}
