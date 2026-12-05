import { Fragment, type ReactNode } from "react";
import { type Block, type Inline, parseMarkdown } from "./parse.ts";

// Draws the tree from parse.ts as React elements (no HTML strings, nothing injected).

function inline(nodes: Inline[]): ReactNode {
  return nodes.map((node, i) => {
    // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one paragraph never reorder
    const key = i;
    switch (node.t) {
      case "text":
        return <Fragment key={key}>{node.v}</Fragment>;
      case "code":
        return <code key={key}>{node.v}</code>;
      case "strong":
        return <strong key={key}>{inline(node.c)}</strong>;
      case "em":
        return <em key={key}>{inline(node.c)}</em>;
      case "del":
        return <del key={key}>{inline(node.c)}</del>;
      case "link":
        return (
          <a key={key} href={node.href} target="_blank" rel="noreferrer noopener">
            {inline(node.c)}
          </a>
        );
      case "image":
        return (
          <img
            key={key}
            src={node.src}
            alt={node.alt}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        );
      case "br":
        return <br key={key} />;
      default:
        return null;
    }
  });
}

function blocks(list: Block[]): ReactNode {
  return list.map((block, i) => {
    // biome-ignore lint/suspicious/noArrayIndexKey: the blocks of one text never reorder
    const key = i;
    switch (block.t) {
      case "heading": {
        const Tag = `h${block.level}` as "h1";
        return <Tag key={key}>{inline(block.c)}</Tag>;
      }
      case "paragraph":
        return <p key={key}>{inline(block.c)}</p>;
      case "code":
        return (
          <pre key={key}>
            {block.lang !== "" && <span className="c--md_lang">{block.lang}</span>}
            <code>{block.v}</code>
          </pre>
        );
      case "quote":
        return <blockquote key={key}>{blocks(block.c)}</blockquote>;
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return (
          <Tag key={key}>
            {block.items.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the items of one list never reorder
              <li key={j}>{blocks(item)}</li>
            ))}
          </Tag>
        );
      }
      case "table":
        return (
          <table key={key}>
            <thead>
              <tr>
                {block.head.map((cell, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: the cells of one row never reorder
                  <th key={j}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the rows of one table never reorder
                <tr key={r}>
                  {row.map((cell, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the cells of one row never reorder
                    <td key={j}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      case "hr":
        return <hr key={key} />;
      case "note":
        return (
          <div key={key} className="c--md_note">
            {blocks(block.c)}
          </div>
        );
      default:
        return null;
    }
  });
}

/** The rendered Markdown, in the reading style of the site. */
export function Markdown({ source }: { source: string }) {
  return <div className="c--md">{blocks(parseMarkdown(source))}</div>;
}
