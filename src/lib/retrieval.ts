import { getSqlite, nowIso } from "./db/client";
import { embedTexts } from "./agent/provider";
import type { ChunkDraft } from "./chunking";

export type RetrievedChunk = {
  id: string;
  documentId: string;
  documentName: string;
  page: number;
  section: string;
  content: string;
  score: number;
};

type RawChunk = Omit<RetrievedChunk, "score" | "documentName"> & {
  documentName?: string;
};

function escapeFtsToken(token: string): string {
  return `"${token.replace(/"/g, '""')}"`;
}

export function buildFtsQuery(query: string): string {
  const sequences =
    query.match(/\p{Script=Han}+|[\p{L}\p{N}_-]{2,}/gu)?.slice(0, 16) || [];
  const tokens = new Set<string>();
  for (const sequence of sequences) {
    if (/\p{Script=Han}/u.test(sequence)) {
      if (sequence.length <= 3) {
        tokens.add(sequence);
      } else {
        for (let index = 0; index <= sequence.length - 3; index++) {
          tokens.add(sequence.slice(index, index + 3));
        }
      }
    } else {
      tokens.add(sequence);
    }
  }
  return Array.from(tokens)
    .slice(0, 24)
    .map(escapeFtsToken)
    .join(" OR ");
}

export function buildFallbackTerms(query: string): string[] {
  const sequences =
    query.match(/\p{Script=Han}+|[\p{L}\p{N}_-]{2,}/gu)?.slice(0, 12) || [];
  const terms = new Set<string>();
  for (const sequence of sequences) {
    if (/\p{Script=Han}/u.test(sequence) && sequence.length > 2) {
      for (let index = 0; index <= sequence.length - 2; index++) {
        terms.add(sequence.slice(index, index + 2));
      }
    } else if (sequence.trim()) {
      terms.add(sequence.trim());
    }
  }
  return Array.from(terms).filter((term) => term.length >= 2).slice(0, 24);
}

function mapRawChunk(row: Record<string, unknown>): RetrievedChunk {
  return {
    id: String(row.id),
    documentId: String(row.documentId),
    documentName: String(row.documentName || "文档"),
    page: Number(row.page),
    section: String(row.section || ""),
    content: String(row.content),
    score: Number(row.score || 0),
  };
}

function documentScope(
  documentIds: string[] | undefined,
): { sql: string; params: string[] } {
  if (!documentIds?.length) return { sql: "", params: [] };
  return {
    sql: ` AND c.document_id IN (${documentIds.map(() => "?").join(",")})`,
    params: documentIds,
  };
}

function lexicalSearch(
  query: string,
  limit = 16,
  documentIds?: string[],
): RetrievedChunk[] {
  const sqlite = getSqlite();
  const ftsQuery = buildFtsQuery(query);
  const scope = documentScope(documentIds);
  const found = new Map<string, RetrievedChunk>();
  if (ftsQuery) {
    try {
      const rows = sqlite
        .prepare(
          `SELECT c.id, c.document_id AS documentId, d.name AS documentName,
                  c.page, c.section, c.content,
                  bm25(chunk_fts, 4.0, 1.0) AS score
           FROM chunk_fts
           JOIN chunks c ON c.id = chunk_fts.chunk_id
           JOIN documents d ON d.id = c.document_id
           WHERE chunk_fts MATCH ? AND d.status = 'ready'${scope.sql}
           ORDER BY score ASC LIMIT ?`,
        )
        .all(ftsQuery, ...scope.params, limit) as Record<string, unknown>[];
      for (const row of rows) {
        const item = mapRawChunk(row);
        found.set(item.id, item);
      }
    } catch {
      // The LIKE fallback below keeps retrieval usable on older SQLite builds.
    }
  }

  const fallbackTerms = buildFallbackTerms(query);
  if (fallbackTerms.length && found.size < limit) {
    const likeConditions = fallbackTerms.map(() => "c.content LIKE ?").join(" OR ");
    const rows = sqlite
      .prepare(
        `SELECT c.id, c.document_id AS documentId, d.name AS documentName,
                c.page, c.section, c.content, 0 AS score
         FROM chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.status = 'ready' AND (${likeConditions})${scope.sql}
         ORDER BY c.created_at DESC LIMIT ?`,
      )
      .all(
        ...fallbackTerms.map((term) => `%${term}%`),
        ...scope.params,
        limit,
      ) as Record<string, unknown>[];
    for (const row of rows) {
      const item = mapRawChunk(row);
      if (!found.has(item.id)) found.set(item.id, item);
    }
  }
  return Array.from(found.values()).slice(0, limit);
}

function cosineSimilarity(left: Float32Array, right: Float32Array): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < length; index++) {
    dot += left[index] * right[index];
    leftNorm += left[index] ** 2;
    rightNorm += right[index] ** 2;
  }
  if (!leftNorm || !rightNorm) return 0;
  return dot / Math.sqrt(leftNorm * rightNorm);
}

function blobToVector(blob: Buffer): Float32Array {
  const copied = Buffer.from(blob);
  return new Float32Array(
    copied.buffer,
    copied.byteOffset,
    Math.floor(copied.byteLength / 4),
  );
}

async function vectorSearch(
  query: string,
  limit = 16,
  documentIds?: string[],
): Promise<RetrievedChunk[]> {
  try {
    const [embedding] = (await embedTexts([query])) || [];
    if (!embedding) return [];
    const vector = Float32Array.from(embedding);
    const scope = documentScope(documentIds);
    const rows = getSqlite()
      .prepare(
        `SELECT c.id, c.document_id AS documentId, c.page, c.section,
                c.content, c.embedding, d.name AS documentName
         FROM chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.status = 'ready' AND c.embedding IS NOT NULL${scope.sql}`,
      )
      .all(...scope.params) as Record<string, unknown>[];
    return rows
      .map((row) => {
        const blob = row.embedding as Buffer;
        return {
          ...mapRawChunk({ ...row, score: 0 }),
          score: cosineSimilarity(vector, blobToVector(blob)),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function searchDocumentChunks(
  query: string,
  limit = 8,
  documentIds?: string[],
): Promise<RetrievedChunk[]> {
  if (documentIds?.length === 0) return [];
  const lexical = lexicalSearch(query, limit * 2, documentIds);
  const vectors = await vectorSearch(query, limit * 2, documentIds);
  const fused = new Map<string, RetrievedChunk>();
  for (const [sourceIndex, items] of [lexical, vectors].entries()) {
    items.forEach((item, index) => {
      const existing = fused.get(item.id);
      const rankedScore = 1 / (60 + index + 1) + (sourceIndex === 0 ? 0.001 : 0);
      if (existing) existing.score += rankedScore;
      else fused.set(item.id, { ...item, score: rankedScore });
    });
  }
  return Array.from(fused.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(Math.max(limit, 1), 12));
}

export function getChunksByIds(ids: string[]): RetrievedChunk[] {
  if (!ids.length) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = getSqlite()
    .prepare(
      `SELECT c.id, c.document_id AS documentId, d.name AS documentName,
              c.page, c.section, c.content, 1 AS score
       FROM chunks c JOIN documents d ON d.id = c.document_id
       WHERE c.id IN (${placeholders})`,
    )
    .all(...ids) as Record<string, unknown>[];
  const order = new Map(ids.map((id, index) => [id, index]));
  return rows
    .map(mapRawChunk)
    .sort((a, b) => (order.get(a.id) || 0) - (order.get(b.id) || 0));
}

export function replaceDocumentChunks(
  documentId: string,
  drafts: ChunkDraft[],
  embeddings: (number[] | null)[],
): void {
  const sqlite = getSqlite();
  sqlite.exec("BEGIN IMMEDIATE");
  try {
    const old = sqlite
      .prepare("SELECT id FROM chunks WHERE document_id = ?")
      .all(documentId) as { id: string }[];
    for (const row of old) {
      sqlite.prepare("DELETE FROM chunk_fts WHERE chunk_id = ?").run(row.id);
    }
    sqlite.prepare("DELETE FROM chunks WHERE document_id = ?").run(documentId);
    const insert = sqlite.prepare(
      `INSERT INTO chunks
       (id, document_id, page, section, content, embedding, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertFts = sqlite.prepare(
      "INSERT INTO chunk_fts(chunk_id, content) VALUES (?, ?)",
    );
    for (const [index, draft] of drafts.entries()) {
      const id = crypto.randomUUID();
      const embedding = embeddings[index];
      const blob = embedding
        ? Buffer.from(Float32Array.from(embedding).buffer)
        : null;
      insert.run(
        id,
        documentId,
        draft.page,
        draft.section,
        draft.content,
        blob,
        nowIso(),
      );
      insertFts.run(id, draft.content);
    }
    sqlite.exec("COMMIT");
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
}

