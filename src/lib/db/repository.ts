import { getSqlite, nowIso } from "./client";
import type {
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  DocumentRecord,
  DocumentStatus,
  MemoryCategory,
  MemoryItem,
  Source,
} from "@/lib/types";

type Row = Record<string, unknown>;

function transaction<T>(work: () => T): T {
  const sqlite = getSqlite();
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    sqlite.exec("COMMIT");
    return result;
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
}

function mapMessage(row: Row): ChatMessage {
  let sources: Source[] = [];
  try {
    sources = JSON.parse(String(row.sources || "[]")) as Source[];
  } catch {
    sources = [];
  }
  return {
    id: String(row.id),
    role: row.role as ChatMessage["role"],
    content: String(row.content),
    sources,
    status: row.status as ChatMessage["status"],
    createdAt: String(row.createdAt),
  };
}

export function createConversation(title = "新对话"): ConversationDetail {
  const id = crypto.randomUUID();
  const now = nowIso();
  getSqlite()
    .prepare(
      `INSERT INTO conversations
       (id, title, summary, summary_until, memory_enabled, created_at, updated_at)
       VALUES (?, ?, '', '', 1, ?, ?)`,
    )
    .run(id, title, now, now);
  return { id, title, summary: "", memoryEnabled: true, messages: [] };
}

export function listConversations(): ConversationSummary[] {
  const rows = getSqlite()
    .prepare(
      `SELECT c.id, c.title, c.updated_at AS updatedAt,
              c.memory_enabled AS memoryEnabled,
              COALESCE((
                SELECT m.content FROM messages m
                WHERE m.conversation_id = c.id
                ORDER BY m.created_at DESC LIMIT 1
              ), '') AS preview
       FROM conversations c
       ORDER BY c.updated_at DESC
       LIMIT 100`,
    )
    .all() as Row[];
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    updatedAt: String(row.updatedAt),
    preview: String(row.preview).slice(0, 90),
    memoryEnabled: Number(row.memoryEnabled) === 1,
  }));
}

export function getConversation(id: string): ConversationDetail | null {
  const row = getSqlite()
    .prepare(
      `SELECT id, title, summary, memory_enabled AS memoryEnabled
       FROM conversations WHERE id = ?`,
    )
    .get(id) as Row | undefined;
  if (!row) return null;
  const rows = getSqlite()
    .prepare(
      `SELECT id, role, content, sources, status, created_at AS createdAt
       FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`,
    )
    .all(id) as Row[];
  return {
    id: String(row.id),
    title: String(row.title),
    summary: String(row.summary || ""),
    memoryEnabled: Number(row.memoryEnabled) === 1,
    messages: rows.map(mapMessage),
  };
}

export function renameConversation(id: string, title: string): void {
  getSqlite()
    .prepare("UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?")
    .run(title.slice(0, 80), nowIso(), id);
}

export function deleteConversation(id: string): void {
  transaction(() => {
    const sqlite = getSqlite();
    sqlite.prepare("DELETE FROM tool_runs WHERE conversation_id = ?").run(id);
    sqlite.prepare("DELETE FROM messages WHERE conversation_id = ?").run(id);
    sqlite.prepare("DELETE FROM conversations WHERE id = ?").run(id);
  });
}

export function updateConversationSummary(
  id: string,
  summary: string,
  until: string,
): void {
  getSqlite()
    .prepare(
      `UPDATE conversations SET summary = ?, summary_until = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(summary, until, nowIso(), id);
}

export function setConversationMemory(id: string, enabled: boolean): void {
  getSqlite()
    .prepare(
      "UPDATE conversations SET memory_enabled = ?, updated_at = ? WHERE id = ?",
    )
    .run(enabled ? 1 : 0, nowIso(), id);
}

export function addMessage(input: {
  id?: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  status?: ChatMessage["status"];
}): ChatMessage {
  const id = input.id || crypto.randomUUID();
  const now = nowIso();
  const sources = input.sources || [];
  const status = input.status || "complete";
  const sqlite = getSqlite();
  transaction(() => {
    sqlite
      .prepare(
        `INSERT INTO messages
         (id, conversation_id, role, content, sources, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.conversationId,
        input.role,
        input.content,
        JSON.stringify(sources),
        status,
        now,
      );
    sqlite
      .prepare("UPDATE conversations SET updated_at = ? WHERE id = ?")
      .run(now, input.conversationId);
  });
  return {
    id,
    role: input.role,
    content: input.content,
    sources,
    status,
    createdAt: now,
  };
}

export function getRecentMessages(
  conversationId: string,
  limit = 12,
): ChatMessage[] {
  const rows = getSqlite()
    .prepare(
      `SELECT id, role, content, sources, status, created_at AS createdAt
       FROM messages WHERE conversation_id = ?
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(conversationId, limit) as Row[];
  return rows.reverse().map(mapMessage);
}

export function getMessagesBefore(
  conversationId: string,
  timestamp: string,
  limit = 60,
): ChatMessage[] {
  const rows = getSqlite()
    .prepare(
      `SELECT id, role, content, sources, status, created_at AS createdAt
       FROM messages WHERE conversation_id = ? AND created_at < ?
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(conversationId, timestamp, limit) as Row[];
  return rows.reverse().map(mapMessage);
}

export function countMessages(conversationId: string): number {
  const result = getSqlite()
    .prepare("SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?")
    .get(conversationId) as { count: number };
  return Number(result.count);
}

export function addDocument(input: {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  path: string;
}): DocumentRecord {
  const now = nowIso();
  const sqlite = getSqlite();
  transaction(() => {
    sqlite
      .prepare(
        `INSERT INTO documents
         (id, name, mime_type, size, path, status, progress, page_count,
          error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'queued', 0, 0, NULL, ?, ?)`,
      )
      .run(
        input.id,
        input.name,
        input.mimeType,
        input.size,
        input.path,
        now,
        now,
      );
    sqlite
      .prepare(
        `INSERT INTO jobs
         (id, kind, document_id, status, attempts, error, created_at, updated_at)
         VALUES (?, 'document_ingest', ?, 'queued', 0, NULL, ?, ?)`,
      )
      .run(crypto.randomUUID(), input.id, now, now);
  });
  return getDocument(input.id)!;
}

function mapDocument(row: Row): DocumentRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    mimeType: String(row.mimeType),
    size: Number(row.size),
    status: row.status as DocumentStatus,
    progress: Number(row.progress),
    pageCount: Number(row.pageCount),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

export function getDocument(id: string): DocumentRecord | null {
  const row = getSqlite()
    .prepare(
      `SELECT id, name, mime_type AS mimeType, size, status, progress,
              page_count AS pageCount, error, created_at AS createdAt,
              updated_at AS updatedAt
       FROM documents WHERE id = ?`,
    )
    .get(id) as Row | undefined;
  return row ? mapDocument(row) : null;
}

export function listDocuments(): DocumentRecord[] {
  const rows = getSqlite()
    .prepare(
      `SELECT id, name, mime_type AS mimeType, size, status, progress,
              page_count AS pageCount, error, created_at AS createdAt,
              updated_at AS updatedAt
       FROM documents ORDER BY created_at DESC LIMIT 100`,
    )
    .all() as Row[];
  return rows.map(mapDocument);
}

export function deleteDocument(id: string): string | null {
  const document = getDocument(id);
  if (!document) return null;
  if (document.status === "processing") {
    throw new Error("文档正在处理中，请稍后再删除");
  }
  const pathResult = getSqlite()
    .prepare("SELECT path FROM documents WHERE id = ?")
    .get(id) as { path: string } | undefined;
  transaction(() => {
    const sqlite = getSqlite();
    const chunkIds = sqlite
      .prepare("SELECT id FROM chunks WHERE document_id = ?")
      .all(id) as { id: string }[];
    for (const row of chunkIds) {
      sqlite.prepare("DELETE FROM chunk_fts WHERE chunk_id = ?").run(row.id);
    }
    sqlite.prepare("DELETE FROM chunks WHERE document_id = ?").run(id);
    sqlite.prepare("DELETE FROM jobs WHERE document_id = ?").run(id);
    sqlite.prepare("DELETE FROM documents WHERE id = ?").run(id);
  });
  return pathResult?.path || null;
}

export function updateDocument(
  id: string,
  values: Partial<{
    status: DocumentStatus;
    progress: number;
    pageCount: number;
    error: string | null;
  }>,
): void {
  const columns: string[] = [];
  const params: (string | number | null)[] = [];
  if (values.status !== undefined) {
    columns.push("status = ?");
    params.push(values.status);
  }
  if (values.progress !== undefined) {
    columns.push("progress = ?");
    params.push(values.progress);
  }
  if (values.pageCount !== undefined) {
    columns.push("page_count = ?");
    params.push(values.pageCount);
  }
  if (values.error !== undefined) {
    columns.push("error = ?");
    params.push(values.error);
  }
  columns.push("updated_at = ?");
  params.push(nowIso(), id);
  getSqlite()
    .prepare(`UPDATE documents SET ${columns.join(", ")} WHERE id = ?`)
    .run(...params);
}

export function listMemories(includeDisabled = true): MemoryItem[] {
  const rows = getSqlite()
    .prepare(
      `SELECT id, category, content, confidence, enabled,
              source_message_id AS sourceMessageId,
              created_at AS createdAt, updated_at AS updatedAt
       FROM memories ${includeDisabled ? "" : "WHERE enabled = 1"}
       ORDER BY updated_at DESC`,
    )
    .all() as Row[];
  return rows.map((row) => ({
    id: String(row.id),
    category: row.category as MemoryCategory,
    content: String(row.content),
    confidence: Number(row.confidence),
    enabled: Number(row.enabled) === 1,
    sourceMessageId: String(row.sourceMessageId),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  }));
}

export function addMemory(input: {
  category: MemoryCategory;
  content: string;
  confidence: number;
  sourceMessageId: string;
}): MemoryItem {
  const id = crypto.randomUUID();
  const now = nowIso();
  getSqlite()
    .prepare(
      `INSERT INTO memories
       (id, category, content, confidence, enabled, source_message_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .run(
      id,
      input.category,
      input.content,
      input.confidence,
      input.sourceMessageId,
      now,
      now,
    );
  return listMemories().find((memory) => memory.id === id)!;
}

export function updateMemory(
  id: string,
  values: Partial<{ content: string; enabled: boolean }>,
): void {
  const columns: string[] = [];
  const params: (string | number)[] = [];
  if (values.content !== undefined) {
    columns.push("content = ?");
    params.push(values.content);
  }
  if (values.enabled !== undefined) {
    columns.push("enabled = ?");
    params.push(values.enabled ? 1 : 0);
  }
  columns.push("updated_at = ?");
  params.push(nowIso(), id);
  getSqlite()
    .prepare(`UPDATE memories SET ${columns.join(", ")} WHERE id = ?`)
    .run(...params);
}

export function deleteMemory(id: string): void {
  getSqlite().prepare("DELETE FROM memories WHERE id = ?").run(id);
}

export function getBooleanSetting(key: string, fallback: boolean): boolean {
  const row = getSqlite()
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row ? row.value === "true" : fallback;
}

export function setSetting(key: string, value: string): void {
  getSqlite()
    .prepare(
      `INSERT INTO settings(key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    )
    .run(key, value);
}

export function getMemorySettings(): boolean {
  return getBooleanSetting("auto_memory", true);
}

export function claimNextDocumentJob(): {
  id: string;
  documentId: string;
  attempts: number;
} | null {
  return transaction(() => {
    const sqlite = getSqlite();
    const candidate = sqlite
      .prepare(
        `SELECT id, document_id AS documentId, attempts FROM jobs
         WHERE kind = 'document_ingest' AND status = 'queued'
           AND attempts < 2
         ORDER BY created_at ASC LIMIT 1`,
      )
      .get() as Row | undefined;
    if (!candidate) return null;
    const now = nowIso();
    sqlite
      .prepare(
        `UPDATE jobs SET status = 'processing', attempts = attempts + 1,
         updated_at = ? WHERE id = ?`,
      )
      .run(now, String(candidate.id));
    return {
      id: String(candidate.id),
      documentId: String(candidate.documentId),
      attempts: Number(candidate.attempts) + 1,
    };
  });
}

export function finishJob(
  id: string,
  status: "complete" | "failed",
  error?: string,
): void {
  getSqlite()
    .prepare(
      "UPDATE jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?",
    )
    .run(status, error || null, nowIso(), id);
}

export function touchWorker(): void {
  setSetting("worker_heartbeat", nowIso());
}

export function getWorkerHeartbeat(): string | null {
  const row = getSqlite()
    .prepare("SELECT value FROM settings WHERE key = 'worker_heartbeat'")
    .get() as { value: string } | undefined;
  return row?.value || null;
}

export function getConversationSummaryState(id: string): {
  summary: string;
  summaryUntil: string;
} | null {
  const row = getSqlite()
    .prepare(
      `SELECT summary, summary_until AS summaryUntil
       FROM conversations WHERE id = ?`,
    )
    .get(id) as Row | undefined;
  if (!row) return null;
  return {
    summary: String(row.summary || ""),
    summaryUntil: String(row.summaryUntil || ""),
  };
}

export function addToolRun(input: {
  id: string;
  conversationId: string;
  messageId: string;
  name: string;
  input: string;
}): void {
  getSqlite()
    .prepare(
      `INSERT INTO tool_runs
       (id, conversation_id, message_id, name, input, output, status, created_at, finished_at)
       VALUES (?, ?, ?, ?, ?, NULL, 'running', ?, NULL)`,
    )
    .run(
      input.id,
      input.conversationId,
      input.messageId,
      input.name,
      input.input,
      nowIso(),
    );
}

export function finishToolRun(
  id: string,
  status: "complete" | "error",
  output: string,
): void {
  getSqlite()
    .prepare(
      "UPDATE tool_runs SET status = ?, output = ?, finished_at = ? WHERE id = ?",
    )
    .run(status, output.slice(0, 100_000), nowIso(), id);
}

export function resetFailedJobsForWorker(): number {
  const result = getSqlite()
    .prepare(
      `UPDATE jobs SET status = 'queued', updated_at = ?
       WHERE status = 'failed' AND attempts > 0`,
    )
    .run(nowIso());
  return Number(result.changes);
}

