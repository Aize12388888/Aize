import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const temporaryDataDir = path.join(
  os.tmpdir(),
  `personal-agent-orchestrator-test-${crypto.randomUUID()}`,
);

type Orchestrator = typeof import("./orchestrator");
type Repository = typeof import("../db/repository");
type Client = typeof import("../db/client");

let orchestrator: Orchestrator;
let repository: Repository;
let client: Client;

beforeAll(async () => {
  process.env.AGENT_DATA_DIR = temporaryDataDir;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_MODEL;
  client = await import("../db/client");
  repository = await import("../db/repository");
  orchestrator = await import("./orchestrator");
});

afterAll(() => {
  client.closeDatabaseForTests();
  fs.rmSync(temporaryDataDir, { recursive: true, force: true });
});

describe("runAgent without a model", () => {
  it("tells text-only models not to pretend they can see image contents", () => {
    const prompt = orchestrator.systemPrompt({
      summary: "",
      memories: [],
      attachedDocuments: [
        { id: "5f9b17d6-a230-4f20-86d4-21379fd3fc1f", name: "截图.png" },
      ],
    });

    expect(prompt).toContain("does not pass image pixels");
    expect(prompt).toContain("OCR text");
    expect(prompt).toContain("never claim to see visual details");
  });

  it("uses the 耄耋 cat persona without calling itself a personal assistant", () => {
    const prompt = orchestrator.systemPrompt({
      summary: "",
      memories: [],
      attachedDocuments: [],
    });

    expect(prompt).toContain("You are 耄耋");
    expect(prompt).toContain("round-headed orange cat");
    expect(prompt).toContain("slightly grumpy but warm-hearted");
    expect(prompt).not.toContain("personal assistant");
  });

  it("streams and persists a clearly marked local demo answer", async () => {
    const events: Parameters<
      Parameters<Orchestrator["runAgent"]>[0]["emit"]
    >[0][] = [];
    const result = await orchestrator.runAgent({
      message: "你好，测试一下",
      emit: (event) => events.push(event),
    });

    const conversation = repository.getConversation(result.conversationId);
    expect(conversation?.messages).toHaveLength(2);
    expect(conversation?.messages[1]).toMatchObject({
      role: "assistant",
      status: "complete",
    });
    expect(conversation?.messages[1].content).toContain("本地演示模式");
    expect(events.some((event) => event.type === "delta")).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "done" });
  });
});
