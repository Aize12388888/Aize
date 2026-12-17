import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const temporaryDataDir = path.join(
  os.tmpdir(),
  `personal-agent-settings-test-${crypto.randomUUID()}`,
);

type SettingsRoute = typeof import("./route");

let route: SettingsRoute;

beforeAll(async () => {
  process.env.AGENT_DATA_DIR = temporaryDataDir;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_MODEL;
  delete process.env.TAVILY_API_KEY;
  route = await import("./route");
});

afterAll(() => {
  fs.rmSync(temporaryDataDir, { recursive: true, force: true });
});

describe("model settings route", () => {
  it("saves model settings without returning the API key", async () => {
    const put = await route.PUT(
      new Request("http://127.0.0.1:3000/api/settings", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          origin: "http://127.0.0.1:3000",
        },
        body: JSON.stringify({
          baseUrl: "https://api.example.com/v1",
          apiKey: "secret-test-key",
          model: "demo-model",
          tavilyApiKey: "tavily-test-key",
        }),
      }),
    );

    expect(put.status).toBe(200);
    const putBody = (await put.json()) as Record<string, unknown>;
    expect(putBody).toMatchObject({
      baseUrl: "https://api.example.com/v1",
      model: "demo-model",
      hasApiKey: true,
      hasTavilyApiKey: true,
      searchConfigured: true,
      configured: true,
    });
    expect(JSON.stringify(putBody)).not.toContain("secret-test-key");
    expect(JSON.stringify(putBody)).not.toContain("tavily-test-key");

    const get = await route.GET();
    const getBody = (await get.json()) as Record<string, unknown>;
    expect(getBody.hasApiKey).toBe(true);
    expect(getBody.hasTavilyApiKey).toBe(true);
    expect(getBody.apiKey).toBeUndefined();
    expect(getBody.tavilyApiKey).toBeUndefined();
  });

  it("accepts loopback host aliases from the local preview", async () => {
    const response = await route.PUT(
      new Request("http://127.0.0.1:3000/api/settings", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          baseUrl: "https://api.example.com/v1",
          model: "demo-model",
        }),
      }),
    );

    expect(response.status).toBe(200);
  });

  it("rejects settings updates from an external origin", async () => {
    const response = await route.PUT(
      new Request("http://127.0.0.1:3000/api/settings", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          origin: "https://example.com",
        },
        body: JSON.stringify({
          baseUrl: "https://api.example.com/v1",
          model: "demo-model",
        }),
      }),
    );

    expect(response.status).toBe(403);
  });
});
