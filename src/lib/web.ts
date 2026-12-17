import { config } from "./config";

type TavilySearchResponse = {
  results?: {
    title?: string;
    url?: string;
    content?: string;
    score?: number;
  }[];
};

type TavilyExtractResponse = {
  results?: {
    url?: string;
    raw_content?: string;
  }[];
  failed_results?: { url?: string; error?: string }[];
};

export class SearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchError";
  }
}

function requireSearchKey(): void {
  if (!config.tavilyApiKey) {
    throw new SearchError("未配置 TAVILY_API_KEY，暂时无法联网检索");
  }
}

async function tavilyRequest<T>(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  requireSearchKey();
  const response = await fetch(`${config.tavilyBaseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: config.tavilyApiKey, ...body }),
    signal,
  });
  if (!response.ok) {
    const message = (await response.text()).slice(0, 280);
    throw new SearchError(`Tavily 返回 ${response.status}: ${message}`);
  }
  return (await response.json()) as T;
}

export async function searchWeb(
  query: string,
  maxResults = 5,
  signal?: AbortSignal,
): Promise<
  { title: string; url: string; content: string; score: number }[]
> {
  const data = await tavilyRequest<TavilySearchResponse>(
    "/search",
    {
      query,
      max_results: Math.min(Math.max(maxResults, 1), 8),
      search_depth: "basic",
      include_answer: false,
      include_raw_content: false,
    },
    signal,
  );
  return (data.results || [])
    .filter((item) => item.url)
    .map((item) => ({
      title: item.title || item.url || "未命名网页",
      url: item.url || "",
      content: item.content || "",
      score: item.score || 0,
    }));
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "0.0.0.0" ||
    host === "::1"
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;
  const octets = ipv4.slice(1).map(Number);
  if (octets.some((octet) => octet > 255)) return true;
  return (
    octets[0] === 10 ||
    octets[0] === 127 ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

export function assertPublicHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SearchError("网页地址格式无效");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new SearchError("只允许读取公开的 HTTP/HTTPS 网页");
  }
  if (url.username || url.password || isPrivateHostname(url.hostname)) {
    throw new SearchError("不允许读取本地或内网地址");
  }
  return url;
}

export async function extractWebPage(
  url: string,
  signal?: AbortSignal,
): Promise<{ title: string; url: string; content: string }> {
  const safeUrl = assertPublicHttpUrl(url);
  const data = await tavilyRequest<TavilyExtractResponse>(
    "/extract",
    {
      urls: [safeUrl.toString()],
      extract_depth: "basic",
      format: "markdown",
    },
    signal,
  );
  const result = data.results?.[0];
  if (!result?.raw_content) {
    const reason = data.failed_results?.[0]?.error;
    throw new SearchError(reason || "未能提取该网页正文");
  }
  return {
    title: safeUrl.hostname,
    url: result.url || safeUrl.toString(),
    content: result.raw_content.slice(0, 30_000),
  };
}

