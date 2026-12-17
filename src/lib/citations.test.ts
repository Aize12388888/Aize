import { describe, expect, it } from "vitest";
import {
  cleanInvalidCitations,
  citationIdsInText,
  selectUsedSources,
} from "./citations";
import type { Source } from "./types";

const sources: Source[] = [
  {
    id: "S1",
    kind: "web",
    title: "来源一",
    url: "https://example.com/1",
    snippet: "摘要",
    accessedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "S2",
    kind: "document",
    title: "报告.pdf",
    documentId: "doc-1",
    page: 3,
    snippet: "摘要",
    accessedAt: "2026-01-01T00:00:00.000Z",
  },
];

describe("citations", () => {
  it("extracts and deduplicates valid IDs", () => {
    expect(citationIdsInText("结论 [S1]，补充 [S2] 与 [S1]")).toEqual([
      "S1",
      "S2",
    ]);
  });

  it("removes model-invented citations", () => {
    expect(cleanInvalidCitations("事实 [S1] 和伪造 [S9]", sources)).toBe(
      "事实 [S1] 和伪造 ",
    );
  });

  it("returns used sources and falls back to all supplied sources", () => {
    expect(selectUsedSources("见 [S2]", sources)).toEqual([sources[1]]);
    expect(selectUsedSources("没有标记", sources)).toEqual(sources);
  });
});

