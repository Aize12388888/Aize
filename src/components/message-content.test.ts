import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MessageContent } from "./message-content";

describe("MessageContent", () => {
  it("renders headings, lists, emphasis, inline code, and citations safely", () => {
    const html = renderToStaticMarkup(
      createElement(MessageContent, {
        content:
          "## 核心结论\n\n- 第一项\n- **第二项** 与 `code` [S1]\n\n<script>alert('x')</script>",
        sources: [
          {
            id: "S1",
            kind: "web",
            title: "示例来源",
            url: "https://example.com",
            snippet: "",
            accessedAt: "2026-12-04T00:00:00.000Z",
          },
        ],
      }),
    );

    expect(html).toContain("<h2");
    expect(html).toContain("<ul");
    expect(html).toContain("<strong>第二项</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("citation-chip");
    expect(html).not.toContain("**第二项**");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
});
