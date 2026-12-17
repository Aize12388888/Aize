import { describe, expect, it } from "vitest";
import {
  chunkTextParts,
  isScannedPage,
  splitMarkdownSections,
  splitText,
} from "./chunking";

describe("chunking", () => {
  it("splits long Chinese text without crossing pages", () => {
    const chunks = chunkTextParts(
      [
        {
          text: "项目背景。".repeat(300),
          page: 2,
          section: "背景",
        },
        {
          text: "第二页内容。".repeat(80),
          page: 3,
          section: "结论",
        },
      ],
      { maxChars: 320, overlapChars: 40 },
    );
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((chunk) => chunk.content.length <= 322)).toBe(true);
    expect(chunks.some((chunk) => chunk.page === 2)).toBe(true);
    expect(chunks.some((chunk) => chunk.page === 3)).toBe(true);
  });

  it("keeps short text intact and discards blank text", () => {
    expect(splitText("  一段短文本。 ")).toEqual(["一段短文本。"]);
    expect(splitText(" \n\n ")).toEqual([]);
  });

  it("detects scanned pages and markdown headings", () => {
    expect(isScannedPage("1 / 20  扫描")).toBe(true);
    expect(
      isScannedPage(
        "这是从扫描文档中识别出的足够多正文，用于判断页面是否已有文本层。".repeat(
          2,
        ),
      ),
    ).toBe(false);
    const sections = splitMarkdownSections("# 标题\n第一段\n## 小节\n第二段");
    expect(sections.map((section) => section.section)).toContain("小节");
  });
});

