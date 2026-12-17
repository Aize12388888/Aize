import { chunkTextParts } from "@/lib/chunking";
import { embedTexts } from "@/lib/agent/provider";
import {
  finishJob,
  getSqlite,
  updateDocument,
} from "@/lib/db/repository-internal";
import { replaceDocumentChunks } from "@/lib/retrieval";
import { extractDocument } from "./extract";

type DocumentRow = {
  id: string;
  name: string;
  mimeType: string;
  path: string;
};

export async function ingestDocument(
  documentId: string,
  jobId: string,
): Promise<void> {
  const row = getSqlite()
    .prepare(
      `SELECT id, name, mime_type AS mimeType, path
       FROM documents WHERE id = ?`,
    )
    .get(documentId) as DocumentRow | undefined;
  if (!row) throw new Error("文档记录不存在");

  updateDocument(documentId, {
    status: "processing",
    progress: 5,
    error: null,
  });
  try {
    const extraction = await extractDocument(
      row.path,
      row.mimeType,
      (progress) => {
        updateDocument(documentId, {
          status: "processing",
          progress: Math.max(5, Math.min(88, Math.round(progress))),
        });
      },
    );
    updateDocument(documentId, { progress: 90, pageCount: extraction.pageCount });
    const drafts = chunkTextParts(extraction.parts);
    if (!drafts.length) throw new Error("文档切分后没有可索引内容");

    const embeddings: (number[] | null)[] = drafts.map(() => null);
    for (let start = 0; start < drafts.length; start += 24) {
      const batch = drafts.slice(start, start + 24);
      try {
        const result = await embedTexts(batch.map((draft) => draft.content));
        if (result) {
          result.forEach((vector, offset) => {
            embeddings[start + offset] = vector;
          });
        }
      } catch {
        // Full-text retrieval remains available when embeddings are absent.
      }
      updateDocument(documentId, {
        progress: Math.min(96, 90 + Math.round((start / drafts.length) * 6)),
      });
    }

    replaceDocumentChunks(documentId, drafts, embeddings);
    updateDocument(documentId, {
      status: "ready",
      progress: 100,
      pageCount: extraction.pageCount,
      error: null,
    });
    finishJob(jobId, "complete");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "文档处理失败，请稍后重试";
    updateDocument(documentId, {
      status: "failed",
      error: message.slice(0, 500),
    });
    finishJob(jobId, "failed", message);
    throw error;
  }
}

