import { z } from "zod";
import type { Source } from "@/lib/types";
import { addToolRun, finishToolRun } from "@/lib/db/repository";
import {
  getChunksByIds,
  searchDocumentChunks,
} from "@/lib/retrieval";
import { extractWebPage, searchWeb } from "@/lib/web";
import type { ProviderTool } from "./provider";

export const toolDefinitions: ProviderTool[] = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the public web for current information. Use this for recent events and facts that need external verification.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "A focused search query" },
          maxResults: {
            type: "integer",
            minimum: 1,
            maximum: 8,
            default: 5,
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_extract",
      description:
        "Extract the readable main content of one public URL found through web search.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "Public HTTP or HTTPS URL" },
        },
        required: ["url"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_documents",
      description:
        "Search the user's uploaded and indexed documents. Use this whenever the answer depends on their files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Keywords or a question" },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 12,
            default: 8,
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_document_chunks",
      description:
        "Read full text for document chunks returned by search_documents.",
      parameters: {
        type: "object",
        properties: {
          chunkIds: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 8,
          },
        },
        required: ["chunkIds"],
        additionalProperties: false,
      },
    },
  },
];

const webSearchInput = z.object({
  query: z.string().trim().min(1).max(500),
  maxResults: z.number().int().min(1).max(8).optional(),
});

const webExtractInput = z.object({
  url: z.string().url(),
});

const documentSearchInput = z.object({
  query: z.string().trim().min(1).max(1000),
  limit: z.number().int().min(1).max(12).optional(),
});

const readChunksInput = z.object({
  chunkIds: z.array(z.string()).min(1).max(8),
});

const toolInputSchemas = {
  web_search: webSearchInput,
  web_extract: webExtractInput,
  search_documents: documentSearchInput,
  read_document_chunks: readChunksInput,
};

export type AgentToolName = keyof typeof toolInputSchemas;

export function isAgentToolName(name: string): name is AgentToolName {
  return name in toolInputSchemas;
}

export function toolLabel(name: AgentToolName): string {
  const labels: Record<AgentToolName, string> = {
    web_search: "检索公开网页",
    web_extract: "读取网页正文",
    search_documents: "检索个人文档",
    read_document_chunks: "读取文档段落",
  };
  return labels[name];
}

export type ToolContext = {
  conversationId: string;
  messageId: string;
  signal?: AbortSignal;
  sources: Map<string, Source>;
  documentIds?: string[];
};

function addSource(
  context: ToolContext,
  identity: string,
  source: Omit<Source, "id" | "accessedAt">,
): Source {
  const id = `source:${identity}`;
  const existing = context.sources.get(id);
  if (existing) return existing;
  const created: Source = {
    ...source,
    id: `S${context.sources.size + 1}`,
    accessedAt: new Date().toISOString(),
  };
  context.sources.set(id, created);
  return created;
}

export function listSources(context: ToolContext): Source[] {
  return Array.from(context.sources.values());
}

export async function runTool(
  call: { id: string; name: string; arguments: string },
  context: ToolContext,
): Promise<{ ok: boolean; output: unknown }> {
  const runId = crypto.randomUUID();
  addToolRun({
    id: runId,
    conversationId: context.conversationId,
    messageId: context.messageId,
    name: call.name,
    input: call.arguments,
  });

  try {
    if (!isAgentToolName(call.name)) {
      throw new Error(`未知工具：${call.name}`);
    }
    let rawInput: unknown;
    try {
      rawInput = JSON.parse(call.arguments || "{}");
    } catch {
      throw new Error("工具参数不是有效 JSON");
    }
    const input = toolInputSchemas[call.name].parse(rawInput);
    let output: unknown;

    if (call.name === "web_search") {
      const parsed = input as z.infer<typeof webSearchInput>;
      const results = await searchWeb(
        parsed.query,
        parsed.maxResults || 5,
        context.signal,
      );
      const mapped = results.map((result) => {
        const source = addSource(context, `web:${result.url}`, {
          kind: "web",
          title: result.title,
          url: result.url,
          snippet: result.content.slice(0, 1200),
        });
        return {
          sourceId: source.id,
          title: result.title,
          url: result.url,
          snippet: result.content,
        };
      });
      output = { query: parsed.query, results: mapped };
    } else if (call.name === "web_extract") {
      const parsed = input as z.infer<typeof webExtractInput>;
      const page = await extractWebPage(parsed.url, context.signal);
      const source = addSource(context, `web:${page.url}`, {
        kind: "web",
        title: page.title,
        url: page.url,
        snippet: page.content.slice(0, 1500),
      });
      output = {
        sourceId: source.id,
        title: page.title,
        url: page.url,
        content: page.content.slice(0, 24_000),
      };
    } else if (call.name === "search_documents") {
      const parsed = input as z.infer<typeof documentSearchInput>;
      const chunks = await searchDocumentChunks(
        parsed.query,
        parsed.limit || 8,
        context.documentIds,
      );
      const results = chunks.map((chunk) => {
        const source = addSource(context, `document:${chunk.id}`, {
          kind: "document",
          title: chunk.documentName,
          documentId: chunk.documentId,
          page: chunk.page,
          snippet: chunk.content.slice(0, 1500),
        });
        return {
          sourceId: source.id,
          chunkId: chunk.id,
          document: chunk.documentName,
          page: chunk.page,
          section: chunk.section,
          content: chunk.content.slice(0, 2400),
        };
      });
      output = { query: parsed.query, results };
    } else {
      const parsed = input as z.infer<typeof readChunksInput>;
      const chunks = getChunksByIds(parsed.chunkIds);
      const results = chunks.map((chunk) => {
        const source = addSource(context, `document:${chunk.id}`, {
          kind: "document",
          title: chunk.documentName,
          documentId: chunk.documentId,
          page: chunk.page,
          snippet: chunk.content.slice(0, 1500),
        });
        return {
          sourceId: source.id,
          chunkId: chunk.id,
          document: chunk.documentName,
          page: chunk.page,
          section: chunk.section,
          content: chunk.content,
        };
      });
      output = { results };
    }

    finishToolRun(runId, "complete", JSON.stringify(output));
    return { ok: true, output };
  } catch (error) {
    const message = error instanceof Error ? error.message : "工具执行失败";
    finishToolRun(runId, "error", JSON.stringify({ error: message }));
    return { ok: false, output: { error: message } };
  }
}

