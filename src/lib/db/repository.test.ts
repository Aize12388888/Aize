import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const temporaryDataDir = path.join(
  os.tmpdir(),
  `personal-agent-test-${crypto.randomUUID()}`,
);

type Repository = typeof import("./repository");
type Retrieval = typeof import("../retrieval");
type Client = typeof import("./client");

let repository: Repository;
let retrieval: Retrieval;
let client: Client;

beforeAll(async () => {
  process.env.AGENT_DATA_DIR = temporaryDataDir;
  process.env.LLM_API_KEY = "";
  process.env.EMBEDDING_MODEL = "";
  client = await import("./client");
  repository = await import("./repository");
  retrieval = await import("../retrieval");
});

afterAll(() => {
  client.closeDatabaseForTests();
  fs.rmSync(temporaryDataDir, { recursive: true, force: true });
});

describe("SQLite repository", () => {
  it("persists a conversation and its messages", () => {
    const conversation = repository.createConversation("测试会话");
    repository.addMessage({
      conversationId: conversation.id,
      role: "user",
      content: "你好",
    });
    repository.addMessage({
      conversationId: conversation.id,
      role: "assistant",
      content: "你好，有什么可以帮你？",
    });
    const loaded = repository.getConversation(conversation.id);
    expect(loaded?.messages).toHaveLength(2);
    expect(repository.listConversations()[0].title).toBe("测试会话");
  });

  it("indexes and retrieves Chinese document chunks", async () => {
    const document = repository.addDocument({
      id: crypto.randomUUID(),
      name: "年度计划.txt",
      mimeType: "text/plain",
      size: 120,
      path: path.join(temporaryDataDir, "annual.txt"),
    });
    repository.updateDocument(document.id, {
      status: "ready",
      progress: 100,
      pageCount: 1,
    });
    retrieval.replaceDocumentChunks(
      document.id,
      [
        {
          content:
            "公司的年度策略是优先发展本地智能体产品。个人 Agent 项目目标是完成资料问答闭环。",
          page: 1,
          section: "策略",
          index: 0,
        },
      ],
      [null],
    );
    const results = await retrieval.searchDocumentChunks("年度策略");
    expect(results[0].documentName).toBe("年度计划.txt");
    expect(results[0].content).toContain("本地智能体");
    const naturalLanguage = await retrieval.searchDocumentChunks(
      "个人 Agent 项目目标",
    );
    expect(naturalLanguage[0].documentName).toBe("年度计划.txt");
    repository.deleteDocument(document.id);
  });

  it("limits document retrieval to attached document IDs", async () => {
    const first = repository.addDocument({
      id: crypto.randomUUID(),
      name: "第一份附件.txt",
      mimeType: "text/plain",
      size: 20,
      path: path.join(temporaryDataDir, "first.txt"),
    });
    const second = repository.addDocument({
      id: crypto.randomUUID(),
      name: "第二份附件.txt",
      mimeType: "text/plain",
      size: 20,
      path: path.join(temporaryDataDir, "second.txt"),
    });
    repository.updateDocument(first.id, { status: "ready", progress: 100 });
    repository.updateDocument(second.id, { status: "ready", progress: 100 });
    retrieval.replaceDocumentChunks(
      first.id,
      [{ content: "附件共享关键词，第一份文档内容。", page: 1, section: "", index: 0 }],
      [null],
    );
    retrieval.replaceDocumentChunks(
      second.id,
      [{ content: "附件共享关键词，第二份文档内容。", page: 1, section: "", index: 0 }],
      [null],
    );

    const results = await retrieval.searchDocumentChunks(
      "附件共享关键词",
      8,
      [first.id],
    );

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((item) => item.documentId === first.id)).toBe(true);
    repository.deleteDocument(first.id);
    repository.deleteDocument(second.id);
  });

  it("stores editable memories and worker state", () => {
    const memory = repository.addMemory({
      category: "preference",
      content: "回答尽量简洁",
      confidence: 0.95,
      sourceMessageId: "message-1",
    });
    repository.updateMemory(memory.id, { enabled: false });
    expect(repository.listMemories(true)[0].enabled).toBe(false);
    repository.deleteMemory(memory.id);
    expect(repository.listMemories(true)).toHaveLength(0);
    repository.touchWorker();
    expect(repository.getWorkerHeartbeat()).toBeTruthy();
  });
});

