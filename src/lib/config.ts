import path from "node:path";
import { readModelSettingsSync } from "@/lib/local-settings";

function numberFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const configuredDataDir = process.env.AGENT_DATA_DIR;
const dataDir = configuredDataDir
  ? path.resolve(/* turbopackIgnore: true */ configuredDataDir)
  : path.join(process.cwd(), "data");
const storedModelSettings = readModelSettingsSync(dataDir);

export const config = {
  dataDir,
  llmBaseUrl: (
    process.env.LLM_BASE_URL ||
    storedModelSettings?.baseUrl ||
    ""
  ).replace(/\/+$/, ""),
  llmApiKey: process.env.LLM_API_KEY || storedModelSettings?.apiKey || "",
  llmModel: process.env.LLM_MODEL || storedModelSettings?.model || "",
  embeddingModel: process.env.EMBEDDING_MODEL || "",
  embeddingDimensions: Number(process.env.EMBEDDING_DIMENSIONS) || undefined,
  tavilyApiKey:
    process.env.TAVILY_API_KEY || storedModelSettings?.tavilyApiKey || "",
  tavilyBaseUrl: (process.env.TAVILY_BASE_URL || "https://api.tavily.com").replace(
    /\/+$/,
    "",
  ),
  toolCallingMode:
    (process.env.TOOL_CALLING_MODE as "auto" | "native" | "json") || "auto",
  maxUploadMb: numberFromEnv("MAX_UPLOAD_MB", 25),
  maxPdfPages: numberFromEnv("MAX_PDF_PAGES", 300),
  ocrLanguages: process.env.OCR_LANGUAGES || "chi_sim+eng",
};

export function getLlmConfigurationIssue(): string | null {
  if (!config.llmBaseUrl) return "未配置 LLM_BASE_URL";
  if (!config.llmApiKey) return "未配置 LLM_API_KEY";
  if (!config.llmModel) return "未配置 LLM_MODEL";
  return null;
}

export function getUploadsDir(): string {
  return path.join(config.dataDir, "uploads");
}

export function getOcrDir(): string {
  return path.join(config.dataDir, "ocr");
}

export function getDatabasePath(): string {
  return path.join(config.dataDir, "agent.sqlite");
}

