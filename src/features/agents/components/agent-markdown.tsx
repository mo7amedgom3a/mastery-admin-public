import { Fragment, type ReactNode } from "react";

/**
 * A small, safe markdown renderer for agent answers: headings, paragraphs, bullet/numbered lists,
 * pipe tables, **bold**, *italic* and `code`. It builds React elements (never HTML strings), so
 * nothing in an answer can inject markup. Refs like `b2c:…` render as code.
 */
export function AgentMarkdown({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  return <div className="ma-agent-md">{blocks.map((block, index) => renderBlock(block, index))}</div>;
}

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; lines: string[] }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; header: string[]; rows: string[][] }
  | { kind: "code"; text: string };

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }
    if (trimmed.startsWith("```")) {
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        body.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push({ kind: "code", text: body.join("\n") });
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }
    if (isTableRow(trimmed) && index + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[index + 1].trim())) {
      const header = cells(trimmed);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && isTableRow(lines[index].trim())) {
        rows.push(cells(lines[index].trim()));
        index += 1;
      }
      blocks.push({ kind: "table", header, rows });
      continue;
    }
    const bullet = /^([-*•]|\d+[.)])\s+/;
    if (bullet.test(trimmed)) {
      const ordered = /^\d/.test(trimmed);
      const items: string[] = [];
      while (index < lines.length && bullet.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(bullet, ""));
        index += 1;
        // Indented continuation lines belong to the previous item.
        while (index < lines.length && /^\s{2,}\S/.test(lines[index]) && !bullet.test(lines[index].trim())) {
          items[items.length - 1] += ` ${lines[index].trim()}`;
          index += 1;
        }
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^(#{1,4}\s|```|[-*•]\s|\d+[.)]\s)/.test(lines[index].trim()) && !isTableRow(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    if (!paragraph.length) {
      paragraph.push(trimmed);
      index += 1;
    }
    blocks.push({ kind: "paragraph", lines: paragraph });
  }
  return blocks;
}

function isTableRow(line: string): boolean {
  return line.startsWith("|") && line.endsWith("|") && line.length > 2;
}

function cells(line: string): string[] {
  return line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function renderBlock(block: Block, key: number): ReactNode {
  switch (block.kind) {
    case "heading":
      return block.level <= 2 ? <h4 key={key}>{inline(block.text)}</h4> : <h5 key={key}>{inline(block.text)}</h5>;
    case "code":
      return (
        <pre key={key} dir="ltr">
          <code>{block.text}</code>
        </pre>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={key}>
          {block.items.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div key={key} className="ma-agent-md__table">
          <table>
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={index}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <td key={index}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return (
        <p key={key}>
          {block.lines.map((line, index) => (
            <Fragment key={index}>
              {index ? <br /> : null}
              {inline(line)}
            </Fragment>
          ))}
        </p>
      );
  }
}

/**
 * `code`, ![image](url), [link](url), **bold**, *italic*, in that precedence; everything else is plain
 * text. Only http(s) links become anchors, and images are shown as their alt text, never loaded: the
 * text can come from scraped web pages.
 */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern =
    /(`[^`]+`)|(!\[[^\]]*\]\([^)\s]+\))|(\[[^\]]+\]\(https?:\/\/[^)\s]+\))|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("`")) {
      out.push(
        <code key={key++} dir="ltr">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      const alt = token.slice(2, token.indexOf("]("));
      out.push(
        <span key={key++} className="text-muted-foreground">
          [{alt || "image"}]
        </span>,
      );
    } else if (match[3]) {
      const split = token.indexOf("](");
      out.push(
        <a
          key={key++}
          href={token.slice(split + 2, -1)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2"
        >
          {token.slice(1, split)}
        </a>,
      );
    } else if (token.startsWith("**")) {
      out.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else {
      out.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
