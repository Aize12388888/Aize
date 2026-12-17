import type { ReactNode } from "react";
import type { Source } from "@/lib/types";

function renderInline(
  text: string,
  sources: Source[],
  keyPrefix: string,
): ReactNode[] {
  const allowed = new Set(sources.map((source) => source.id));
  const parts = text.split(
    /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[S\d+\]|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g,
  );
  return parts.filter(Boolean).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const citation = /^\[(S\d+)\]$/.exec(part);
    if (citation && allowed.has(citation[1])) {
      return (
        <span
          className="citation-chip"
          title={sources.find((source) => source.id === citation[1])?.title}
          key={key}
        >
          {citation[1]}
        </span>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) {
      return (
        <a href={link[2]} target="_blank" rel="noopener noreferrer" key={key}>
          {link[1]}
        </a>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

function renderMarkdownSection(
  text: string,
  sources: Source[],
  keyPrefix: string,
): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4";
      nodes.push(
        <Tag key={`${keyPrefix}-heading-${index}`}>
          {renderInline(heading[2], sources, `${keyPrefix}-heading-${index}`)}
        </Tag>,
      );
      index += 1;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^[-*]\s+/, ""));
        index += 1;
      }
      nodes.push(
        <ul key={`${keyPrefix}-ul-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={`${keyPrefix}-li-${index}-${itemIndex}`}>
              {renderInline(
                item,
                sources,
                `${keyPrefix}-li-${index}-${itemIndex}`,
              )}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index])) {
        items.push(lines[index].replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      nodes.push(
        <ol key={`${keyPrefix}-ol-${index}`}>
          {items.map((item, itemIndex) => (
            <li key={`${keyPrefix}-oli-${index}-${itemIndex}`}>
              {renderInline(
                item,
                sources,
                `${keyPrefix}-oli-${index}-${itemIndex}`,
              )}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ""));
        index += 1;
      }
      nodes.push(
        <blockquote key={`${keyPrefix}-quote-${index}`}>
          {renderInline(quote.join("\n"), sources, `${keyPrefix}-quote-${index}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^-{3,}$/.test(line.trim())) {
      nodes.push(<hr key={`${keyPrefix}-hr-${index}`} />);
      index += 1;
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s+/.test(lines[index]) &&
      !/^[-*]\s+/.test(lines[index]) &&
      !/^\d+\.\s+/.test(lines[index]) &&
      !/^>\s?/.test(lines[index]) &&
      !/^-{3,}$/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    nodes.push(
      <p key={`${keyPrefix}-p-${index}`}>
        {renderInline(paragraph.join("\n"), sources, `${keyPrefix}-p-${index}`)}
      </p>,
    );
  }

  return nodes;
}

export function MessageContent({
  content,
  sources,
}: {
  content: string;
  sources: Source[];
}) {
  const codeSegments = content.split(/```(?:[a-zA-Z0-9_-]+)?\n?/);
  return (
    <div className="answer-text">
      {codeSegments.map((segment, index) => {
        if (index % 2 === 1) {
          return (
            <pre className="code-block" key={index}>
              {segment.replace(/\n$/, "")}
            </pre>
          );
        }
        return renderMarkdownSection(segment, sources, `segment-${index}`);
      })}
    </div>
  );
}

