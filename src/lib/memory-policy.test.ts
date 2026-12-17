import { describe, expect, it } from "vitest";
import {
  dedupeMemories,
  memoryExtractionSchema,
  normalizeMemory,
  shouldStoreMemory,
} from "./memory-policy";

describe("memory policy", () => {
  it("accepts stable user preferences and rejects secrets", () => {
    expect(
      shouldStoreMemory({
        category: "preference",
        content: "回答时优先给出可执行的短方案",
        confidence: 0.92,
      }),
    ).toBe(true);
    expect(
      shouldStoreMemory({
        category: "profile",
        content: "我的 API key: sk-secret1234567890",
        confidence: 0.99,
      }),
    ).toBe(false);
  });

  it("requires confidence and filters transient statements", () => {
    expect(
      shouldStoreMemory({
        category: "profile",
        content: "我在杭州",
        confidence: 0.5,
      }),
    ).toBe(false);
    expect(
      shouldStoreMemory({
        category: "profile",
        content: "今天心情不太好",
        confidence: 0.95,
      }),
    ).toBe(false);
  });

  it("deduplicates normalized memories", () => {
    const candidates = [
      {
        category: "preference" as const,
        content: "我喜欢简洁回答。",
        confidence: 0.95,
      },
      {
        category: "preference" as const,
        content: "我喜欢简洁回答",
        confidence: 0.9,
      },
    ];
    expect(
      dedupeMemories(candidates, [
        { category: "preference", content: "我喜欢简洁回答" },
      ]),
    ).toEqual([]);
    expect(normalizeMemory("A， B。")).toBe("ab");
  });

  it("validates model JSON", () => {
    expect(
      memoryExtractionSchema.parse({
        memories: [
          { category: "project", content: "正在开发个人 Agent", confidence: 0.9 },
        ],
      }).memories,
    ).toHaveLength(1);
  });
});

