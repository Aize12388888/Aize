import {
  addMemory,
  getMemorySettings,
  listMemories,
} from "@/lib/db/repository";
import {
  dedupeMemories,
  memoryExtractionSchema,
  parseJsonObject,
  shouldStoreMemory,
} from "./memory-helpers";
import type { ChatMessage } from "@/lib/types";
import { completeText, type ProviderMessage } from "./provider";

export async function extractAndStoreMemories(input: {
  messages: ChatMessage[];
  conversationMemoryEnabled: boolean;
}): Promise<{ id: string; content: string }[]> {
  if (!getMemorySettings() || !input.conversationMemoryEnabled) return [];
  const userMessages = input.messages
    .filter((message) => message.role === "user" && message.status === "complete")
    .slice(-10);
  if (!userMessages.length) return [];
  const existing = listMemories(true);
  const prompt: ProviderMessage[] = [
    {
      role: "system",
      content: `You extract durable user memories for a personal assistant.
Return only JSON: {"memories":[{"category":"preference|profile|project|instruction","content":"short factual statement in the user's language","confidence":0.0}]}.
Remember only stable preferences, profile facts, active projects, or standing instructions explicitly stated by the user.
Never infer sensitive traits, passwords, keys, financial details, transient moods, one-time requests, or facts mentioned only by an assistant/tool.
At most 5 entries. Return {"memories":[]} when nothing is sufficiently durable.`,
    },
    {
      role: "user",
      content: `Existing memories:\n${existing
        .map((memory) => `- [${memory.category}] ${memory.content}`)
        .join("\n") || "(none)"}\n\nUser messages:\n${userMessages
        .map((message) => `- ${message.content}`)
        .join("\n")}`,
    },
  ];

  try {
    const raw = await completeText(prompt, { json: true });
    const parsed = memoryExtractionSchema.parse(parseJsonObject(raw));
    const candidates = dedupeMemories(
      parsed.memories.filter(shouldStoreMemory),
      existing,
    );
    const sourceMessageId = userMessages[userMessages.length - 1].id;
    return candidates.map((candidate) => {
      const memory = addMemory({
        category: candidate.category,
        content: candidate.content,
        confidence: candidate.confidence,
        sourceMessageId,
      });
      return { id: memory.id, content: memory.content };
    });
  } catch {
    // Memory extraction is best effort and must never block a chat response.
    return [];
  }
}

export { parseJsonObject };

