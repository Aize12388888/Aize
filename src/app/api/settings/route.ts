import { z } from "zod";
import { config, getLlmConfigurationIssue } from "@/lib/config";
import { writeModelSettings } from "@/lib/local-settings";
import { hasValidLocalOrigin } from "@/lib/local-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const settingsInputSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .url()
    .refine((value) => {
      const protocol = new URL(value).protocol;
      return protocol === "https:" || protocol === "http:";
    }, "模型接口地址必须使用 http 或 https"),
  apiKey: z.string().trim().max(4096).optional(),
  model: z.string().trim().min(1).max(200),
  tavilyApiKey: z.string().trim().max(4096).optional(),
});

function settingsState() {
  return {
    baseUrl: config.llmBaseUrl,
    model: config.llmModel,
    hasApiKey: Boolean(config.llmApiKey),
    hasTavilyApiKey: Boolean(config.tavilyApiKey),
    searchConfigured: Boolean(config.tavilyApiKey),
    configured: !getLlmConfigurationIssue(),
  };
}

function noStoreJson(body: unknown, init?: ResponseInit): Response {
  return Response.json(body, {
    ...init,
    headers: {
      ...init?.headers,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(): Promise<Response> {
  return noStoreJson(settingsState());
}

export async function PUT(request: Request): Promise<Response> {
  if (!hasValidLocalOrigin(request)) {
    return noStoreJson({ error: "请求来源无效" }, { status: 403 });
  }

  let input: z.infer<typeof settingsInputSchema>;
  try {
    input = settingsInputSchema.parse(await request.json());
  } catch {
    return noStoreJson(
      {
        error:
          "请填写有效的模型接口地址、API Key 和模型名称",
      },
      { status: 400 },
    );
  }

  const apiKey = input.apiKey?.trim() || config.llmApiKey;
  if (!apiKey) {
    return noStoreJson({ error: "首次配置必须填写 API Key" }, { status: 400 });
  }

  const nextSettings = {
    baseUrl: input.baseUrl.replace(/\/+$/, ""),
    apiKey,
    model: input.model,
    tavilyApiKey: input.tavilyApiKey?.trim() || config.tavilyApiKey,
  };

  try {
    await writeModelSettings(config.dataDir, nextSettings);
  } catch {
    return noStoreJson(
      { error: "无法保存模型设置，请检查本机数据目录权限" },
      { status: 500 },
    );
  }

  config.llmBaseUrl = nextSettings.baseUrl;
  config.llmApiKey = nextSettings.apiKey;
  config.llmModel = nextSettings.model;
  config.tavilyApiKey = nextSettings.tavilyApiKey;

  return noStoreJson(settingsState());
}
