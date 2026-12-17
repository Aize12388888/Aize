import { config, getLlmConfigurationIssue } from "@/lib/config";
import { getWorkerHeartbeat } from "@/lib/db/repository";
import { isOcrReady } from "@/lib/documents/ocr";
import type { HealthState } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const issues: string[] = [];
  const llmIssue = getLlmConfigurationIssue();
  if (llmIssue) issues.push(llmIssue);
  if (!config.tavilyApiKey) issues.push("未配置 TAVILY_API_KEY，联网工具不可用");
  const ocrReady = isOcrReady();
  if (!ocrReady) issues.push("未安装 OCR 语言包，请运行 pnpm ocr:setup");

  const heartbeat = getWorkerHeartbeat();
  const heartbeatAge = heartbeat
    ? Date.now() - new Date(heartbeat).getTime()
    : Number.POSITIVE_INFINITY;
  const worker: HealthState["worker"] =
    heartbeatAge < 15_000
      ? "online"
      : heartbeatAge < 60_000
        ? "stale"
        : "offline";
  if (worker !== "online") {
    issues.push("文档处理 worker 未运行，上传任务会停留在队列中");
  }

  const state: HealthState = {
    ok: !llmIssue,
    database: true,
    worker,
    llmConfigured: !llmIssue,
    searchConfigured: Boolean(config.tavilyApiKey),
    ocrReady,
    issues,
  };
  return Response.json(state);
}

