import { config, getLlmConfigurationIssue } from "@/lib/config";

export type ProviderMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: NativeToolCall[];
    }
  | { role: "tool"; content: string; tool_call_id: string };

export type NativeToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ProviderTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ProviderTurn = {
  content: string;
  toolCalls: NativeToolCall[];
};

export class ProviderError extends Error {
  statusCode?: number;
  unsupportedTools: boolean;

  constructor(
    message: string,
    options: { statusCode?: number; unsupportedTools?: boolean } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.statusCode = options.statusCode;
    this.unsupportedTools = options.unsupportedTools || false;
  }
}

let nativeToolsUnsupported = false;

function ensureConfigured(): void {
  const issue = getLlmConfigurationIssue();
  if (issue) {
    throw new ProviderError(issue, { statusCode: 503 });
  }
}

function isUnsupportedTools(status: number, body: string): boolean {
  if (![400, 404, 409, 422].includes(status)) return false;
  return /tool|function|tool_choice|stream/i.test(body);
}

function providerDetail(body: string): string {
  try {
    const parsed = JSON.parse(body) as {
      error?: string | { message?: string };
      message?: string;
    };
    const detail =
      typeof parsed.error === "string"
        ? parsed.error
        : parsed.error?.message || parsed.message;
    if (detail) return detail;
  } catch {
    // Plain-text provider errors are handled below.
  }
  return body;
}

export function formatProviderFailure(status: number, body: string): string {
  const normalized = body.toLowerCase();
  if (
    status === 402 ||
    normalized.includes("insufficient_balance") ||
    normalized.includes("insufficient balance")
  ) {
    return "模型账户余额不足。请到模型服务控制台充值，或在设置中更换可用的 API Key / 模型后重试。";
  }
  if (status === 401 || normalized.includes("invalid_api_key")) {
    return "模型 API Key 无效或已失效。请打开设置，重新填写 Key 后重试。";
  }
  if (status === 429) {
    return "模型请求过于频繁或额度暂时用完。请稍后重试，或在设置中更换模型服务。";
  }
  if (status === 403) {
    return "当前 API Key 无权使用这个模型。请检查模型权限或更换模型后重试。";
  }

  const detail = providerDetail(body)
    .replace(/sk-[A-Za-z0-9_-]+/g, "[已隐藏密钥]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return `模型服务请求失败（${status}）${detail ? `：${detail}` : "，请检查设置后重试"}`;
}

async function providerRequest(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Response> {
  ensureConfigured();
  const response = await fetch(`${config.llmBaseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.llmApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new ProviderError(
      formatProviderFailure(response.status, text),
      {
        statusCode: response.status,
        unsupportedTools: isUnsupportedTools(response.status, text),
      },
    );
  }
  return response;
}

export function canUseNativeTools(): boolean {
  return config.toolCallingMode !== "json" && !nativeToolsUnsupported;
}

export function markNativeToolsUnsupported(): void {
  nativeToolsUnsupported = true;
}

function accumulateToolCall(
  accumulated: Map<
    number,
    { id: string; name: string; arguments: string }
  >,
  delta: {
    index?: number;
    id?: string;
    function?: { name?: string; arguments?: string };
  },
): void {
  const index = delta.index ?? 0;
  const current = accumulated.get(index) || {
    id: "",
    name: "",
    arguments: "",
  };
  if (delta.id) current.id = delta.id;
  if (delta.function?.name) current.name += delta.function.name;
  if (delta.function?.arguments) {
    current.arguments += delta.function.arguments;
  }
  accumulated.set(index, current);
}

export async function streamNativeTurn(
  messages: ProviderMessage[],
  tools: ProviderTool[],
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<ProviderTurn> {
  const response = await providerRequest(
    "/chat/completions",
    {
      model: config.llmModel,
      messages,
      tools,
      tool_choice: "auto",
      stream: true,
    },
    signal,
  );
  if (!response.body) {
    throw new ProviderError("模型服务没有返回可读取的响应流");
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = (await response.json()) as {
      choices?: {
        message?: {
          content?: string | null;
          tool_calls?: NativeToolCall[];
        };
      }[];
    };
    const message = data.choices?.[0]?.message;
    if (!message) throw new ProviderError("模型返回格式无效");
    if (message.content) onText(message.content);
    return {
      content: message.content || "",
      toolCalls: message.tool_calls || [],
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  const calls = new Map<
    number,
    { id: string; name: string; arguments: string }
  >();

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let data: {
      choices?: {
        delta?: {
          content?: string;
          tool_calls?: {
            index?: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }[];
        };
      }[];
    };
    try {
      data = JSON.parse(payload);
    } catch {
      return;
    }
    const delta = data.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === "string" && delta.content) {
      content += delta.content;
      onText(delta.content);
    }
    for (const call of delta.tool_calls || []) {
      accumulateToolCall(calls, call);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) processLine(line);
  }
  if (buffer) processLine(buffer);

  const toolCalls = Array.from(calls.entries())
    .sort(([a], [b]) => a - b)
    .map(([, call], index) => ({
      id: call.id || `call_${index}_${crypto.randomUUID()}`,
      type: "function" as const,
      function: {
        name: call.name,
        arguments: call.arguments || "{}",
      },
    }));
  return { content, toolCalls };
}

export async function completeText(
  messages: ProviderMessage[],
  options: { json?: boolean; signal?: AbortSignal } = {},
): Promise<string> {
  const body: Record<string, unknown> = {
    model: config.llmModel,
    messages,
    temperature: 0.2,
  };
  if (options.json) body.response_format = { type: "json_object" };

  let response: Response;
  try {
    response = await providerRequest("/chat/completions", body, options.signal);
  } catch (error) {
    if (
      options.json &&
      error instanceof ProviderError &&
      error.statusCode === 400 &&
      /response_format|json/i.test(error.message)
    ) {
      delete body.response_format;
      response = await providerRequest(
        "/chat/completions",
        body,
        options.signal,
      );
    } else {
      throw error;
    }
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new ProviderError("模型返回了空内容");
  return content;
}

export async function embedTexts(
  texts: string[],
  signal?: AbortSignal,
): Promise<number[][] | null> {
  if (!config.embeddingModel || !config.llmApiKey || !config.llmBaseUrl) {
    return null;
  }
  const response = await providerRequest(
    "/embeddings",
    { model: config.embeddingModel, input: texts },
    signal,
  );
  const data = (await response.json()) as {
    data?: { index: number; embedding: number[] }[];
  };
  if (!data.data) return null;
  return data.data
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding);
}

export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new ProviderError("模型未返回有效的 JSON");
  }
}

