import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

let stopping = false;
const sleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function main() {
  const {
    claimNextDocumentJob,
    ensureDataDirectories,
    getSqlite,
    ingestDocument,
    touchWorker,
  } = await import("../src/lib/worker-runtime");
  ensureDataDirectories();
  getSqlite();
  console.log("[worker] document worker started");
  while (!stopping) {
    touchWorker();
    const job = claimNextDocumentJob();
    if (!job) {
      await sleep(1500);
      continue;
    }
    console.log(`[worker] processing ${job.documentId}`);
    try {
      await ingestDocument(job.documentId, job.id);
      console.log(`[worker] completed ${job.documentId}`);
    } catch (error) {
      console.error(
        `[worker] failed ${job.documentId}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
}

async function shutdown() {
  stopping = true;
  const { terminateOcrWorker } = await import("../src/lib/worker-runtime");
  await terminateOcrWorker().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
void main();

