export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  preview: string;
  memoryEnabled: boolean;
};

export type Source = {
  id: string;
  kind: "web" | "document";
  title: string;
  url?: string;
  documentId?: string;
  page?: number;
  snippet: string;
  accessedAt: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  attachments?: { id: string; name: string }[];
  status: "complete" | "streaming" | "error";
  createdAt: string;
};

export type ConversationDetail = {
  id: string;
  title: string;
  summary: string;
  memoryEnabled: boolean;
  messages: ChatMessage[];
};

export type ToolEvent = {
  id: string;
  name: string;
  label: string;
  status: "running" | "complete" | "error";
  detail?: string;
};

export type ChatEvent =
  | { type: "conversation"; conversationId: string; title: string }
  | { type: "delta"; text: string }
  | { type: "tool"; tool: ToolEvent }
  | { type: "sources"; sources: Source[] }
  | { type: "memory"; memoryId: string; content: string }
  | { type: "done"; messageId: string; sources: Source[] }
  | { type: "error"; code: string; message: string; retryable: boolean };

export type ChatRequest = {
  conversationId?: string;
  message: string;
  documentIds?: string[];
};

export type DocumentStatus =
  | "queued"
  | "processing"
  | "ready"
  | "failed";

export type DocumentRecord = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  status: DocumentStatus;
  progress: number;
  pageCount: number;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MemoryCategory = "preference" | "profile" | "project" | "instruction";

export type MemoryItem = {
  id: string;
  category: MemoryCategory;
  content: string;
  confidence: number;
  enabled: boolean;
  sourceMessageId: string;
  createdAt: string;
  updatedAt: string;
};

export type MemorySettings = {
  enabled: boolean;
};

export type HealthState = {
  ok: boolean;
  database: boolean;
  worker: "online" | "stale" | "offline";
  llmConfigured: boolean;
  searchConfigured: boolean;
  ocrReady: boolean;
  issues: string[];
};

