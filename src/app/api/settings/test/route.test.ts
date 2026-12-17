import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  completeText: vi.fn(),
  searchWeb: vi.fn(),
}));

vi.mock("@/lib/agent/provider", () => ({
  completeText: mocks.completeText,
}));
vi.mock("@/lib/web", () => ({ searchWeb: mocks.searchWeb }));

import { POST } from "./route";

function request(mode: "model" | "search"): Request {
  return new Request("http://127.0.0.1:3000/api/settings/test", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
    },
    body: JSON.stringify({ mode }),
  });
}

describe("settings connection test route", () => {
  beforeEach(() => {
    mocks.completeText.mockReset();
    mocks.searchWeb.mockReset();
  });

  it("tests the model with a minimal text request", async () => {
    mocks.completeText.mockResolvedValue("OK");

    const response = await POST(request("model"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      message: "模型连接正常",
    });
    expect(mocks.completeText).toHaveBeenCalledOnce();
  });

  it("tests search and reports the number of returned results", async () => {
    mocks.searchWeb.mockResolvedValue([
      { title: "Example", url: "https://example.com", content: "", score: 1 },
    ]);

    const response = await POST(request("search"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      message: "联网搜索正常，返回 1 条结果",
    });
    expect(mocks.searchWeb).toHaveBeenCalledOnce();
  });
});
