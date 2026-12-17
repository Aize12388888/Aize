import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config, getDatabasePath, getUploadsDir } from "@/lib/config";

let sqliteInstance: DatabaseSync | null = null;

function migrate(sqlite: DatabaseSync) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      summary_until TEXT NOT NULL DEFAULT '',
      memory_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      sources TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'complete',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_conversation_idx
      ON messages(conversation_id, created_at);
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      path TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      page INTEGER NOT NULL,
      section TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      embedding BLOB,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chunks_document_idx ON chunks(document_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5(
      chunk_id UNINDEXED,
      content,
      tokenize='trigram'
    );
    CREATE TABLE IF NOT EXISTS tool_runs (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      name TEXT NOT NULL,
      input TEXT NOT NULL,
      output TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      document_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      confidence REAL NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      source_message_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    INSERT OR IGNORE INTO settings(key, value) VALUES ('auto_memory', 'true');
    UPDATE documents
      SET status = 'queued', progress = 0,
          error = '应用重启，任务已重新排队'
      WHERE status = 'processing';
    UPDATE jobs
      SET status = 'queued', updated_at = datetime('now')
      WHERE status = 'processing';
  `);

  const conversationColumns = sqlite
    .prepare("PRAGMA table_info(conversations)")
    .all() as { name: string }[];
  if (!conversationColumns.some((column) => column.name === "summary_until")) {
    sqlite.exec(
      "ALTER TABLE conversations ADD COLUMN summary_until TEXT NOT NULL DEFAULT ''",
    );
  }
}

export function getSqlite(): DatabaseSync {
  if (sqliteInstance) return sqliteInstance;

  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(getUploadsDir(), { recursive: true });
  const dbPath = getDatabasePath();
  sqliteInstance = new DatabaseSync(dbPath);
  sqliteInstance.exec("PRAGMA journal_mode = WAL");
  sqliteInstance.exec("PRAGMA foreign_keys = ON");
  sqliteInstance.exec("PRAGMA busy_timeout = 5000");
  migrate(sqliteInstance);
  return sqliteInstance;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function ensureDataDirectories(): void {
  fs.mkdirSync(path.join(config.dataDir, "ocr"), { recursive: true });
  fs.mkdirSync(getUploadsDir(), { recursive: true });
}

export function closeDatabaseForTests(): void {
  sqliteInstance?.close();
  sqliteInstance = null;
}

