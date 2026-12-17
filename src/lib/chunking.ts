export type TextPart = {
  text: string;
  page: number;
  section: string;
};

export type ChunkDraft = {
  content: string;
  page: number;
  section: string;
  index: number;
};

function preferredBreak(text: string, start: number, hardEnd: number): number {
  const minimum = start + Math.min(280, Math.floor((hardEnd - start) * 0.55));
  const window = text.slice(minimum, hardEnd);
  const candidates = [
    window.lastIndexOf("\n\n"),
    window.lastIndexOf("\n"),
    window.lastIndexOf("。"),
    window.lastIndexOf("！"),
    window.lastIndexOf("？"),
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  ];
  const found = Math.max(...candidates);
  if (found >= 0) {
    const punctuationLength = window[found] === "." || window[found] === "!"
      ? 2
      : 1;
    return minimum + found + punctuationLength;
  }
  return hardEnd;
}

export function splitText(
  text: string,
  options: { maxChars?: number; overlapChars?: number } = {},
): string[] {
  const maxChars = options.maxChars || 800;
  const overlapChars = options.overlapChars ?? 120;
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();

  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const result: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    const hardEnd = Math.min(start + maxChars, normalized.length);
    const end =
      hardEnd === normalized.length
        ? hardEnd
        : preferredBreak(normalized, start, hardEnd);
    const piece = normalized.slice(start, end).trim();
    if (piece) result.push(piece);
    if (end >= normalized.length) break;
    const next = Math.max(end - overlapChars, start + 1);
    start = next;
  }
  return result;
}

export function chunkTextParts(
  parts: TextPart[],
  options?: { maxChars?: number; overlapChars?: number },
): ChunkDraft[] {
  const drafts: ChunkDraft[] = [];
  let index = 0;
  for (const part of parts) {
    for (const content of splitText(part.text, options)) {
      drafts.push({
        content,
        page: part.page,
        section: part.section,
        index: index++,
      });
    }
  }
  return drafts;
}

export function isScannedPage(text: string): boolean {
  const meaningful = text.replace(/[\s\p{P}\p{S}]/gu, "");
  return meaningful.length < 40;
}

export function splitMarkdownSections(text: string): TextPart[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sections: TextPart[] = [];
  let heading = "正文";
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join("\n").trim();
    if (content) sections.push({ text: content, page: 1, section: heading });
    buffer = [];
  };

  for (const line of lines) {
    const match = /^(#{1,6})\s+(.+)$/.exec(line);
    if (match) {
      flush();
      heading = match[2].trim();
    }
    buffer.push(line);
  }
  flush();
  return sections.length ? sections : [{ text, page: 1, section: "正文" }];
}

