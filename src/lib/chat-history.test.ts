import { describe, expect, it } from "vitest";
import {
  groupConversationsByDate,
  previousUserContent,
} from "./chat-history";

describe("chat history helpers", () => {
  it("groups conversations into today, recent seven days, and older", () => {
    const now = new Date("2026-12-04T12:00:00.000Z");
    const groups = groupConversationsByDate(
      [
        {
          id: "today",
          title: "今天",
          preview: "",
          updatedAt: "2026-12-04T08:00:00.000Z",
          memoryEnabled: true,
        },
        {
          id: "week",
          title: "近七天",
          preview: "",
          updatedAt: "2026-12-01T08:00:00.000Z",
          memoryEnabled: true,
        },
        {
          id: "old",
          title: "更早",
          preview: "",
          updatedAt: "2026-11-01T08:00:00.000Z",
          memoryEnabled: true,
        },
      ],
      now,
    );

    expect(groups.map((group) => group.label)).toEqual([
      "今天",
      "近 7 天",
      "更早",
    ]);
    expect(groups.flatMap((group) => group.items).map((item) => item.id)).toEqual([
      "today",
      "week",
      "old",
    ]);
  });

  it("finds the user message preceding an assistant response", () => {
    const messages = [
      {
        id: "u1",
        role: "user" as const,
        content: "第一个问题",
        sources: [],
        status: "complete" as const,
        createdAt: "2026-12-04T08:00:00.000Z",
      },
      {
        id: "a1",
        role: "assistant" as const,
        content: "回答",
        sources: [],
        status: "complete" as const,
        createdAt: "2026-12-04T08:01:00.000Z",
      },
      {
        id: "u2",
        role: "user" as const,
        content: "第二个问题",
        sources: [],
        status: "complete" as const,
        createdAt: "2026-12-04T08:02:00.000Z",
      },
    ];

    expect(previousUserContent(messages, 1)).toBe("第一个问题");
    expect(previousUserContent(messages, 2)).toBe("第一个问题");
  });
});
