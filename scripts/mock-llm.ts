import http from "node:http";

const port = Number(process.env.MOCK_LLM_PORT || 4110);

function readBody(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function json(response: http.ServerResponse, value: unknown) {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(value));
}

function stream(response: http.ServerResponse, payload: unknown) {
  response.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
  });
  response.write(`data: ${JSON.stringify(payload)}\n\n`);
  response.write("data: [DONE]\n\n");
  response.end();
}

const server = http.createServer(async (request, response) => {
  if (request.url === "/health") {
    return json(response, { ok: true });
  }
  if (request.url === "/search") {
    return json(response, {
      results: [
        {
          title: "Agent 最新动态",
          url: "https://example.com/agent-news",
          content: "模拟搜索结果显示：本地个人 Agent 更重视引用与数据边界。",
          score: 0.98,
        },
      ],
    });
  }
  if (request.url === "/extract") {
    return json(response, {
      results: [
        {
          url: "https://example.com/agent-news",
          raw_content:
            "这是模拟网页正文。个人 Agent 应展示可核对来源，并保护本地资料。",
        },
      ],
    });
  }
  if (request.url !== "/chat/completions") {
    response.writeHead(404);
    return response.end();
  }

  const body = await readBody(request);
  if (body.response_format) {
    return json(response, {
      choices: [
        {
          message: {
            content: JSON.stringify({
              memories: [
                {
                  category: "preference",
                  content: "用户偏好简洁、可执行的回答",
                  confidence: 0.96,
                },
              ],
            }),
          },
        },
      ],
    });
  }

  const messages = (body.messages || []) as {
    role: string;
    content?: string;
  }[];
  const hasToolResult = messages.some((message) => message.role === "tool");
  const lastUser =
    [...messages].reverse().find((message) => message.role === "user")?.content ||
    "";

  if (!body.stream) {
    return json(response, {
      choices: [{ message: { content: "滚动摘要：用户正在测试个人 Agent。" } }],
    });
  }

  if (!hasToolResult && Array.isArray(body.tools) && body.tools.length) {
    const wantsDocument = lastUser.includes("文档") || lastUser.includes("资料");
    const toolName = wantsDocument ? "search_documents" : "web_search";
    const argumentsObject = wantsDocument
      ? { query: "个人 Agent 项目目标", limit: 3 }
      : { query: "Agent 最新动态", maxResults: 3 };
    stream(response, {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: `mock-call-${Date.now()}`,
                type: "function",
                function: {
                  name: toolName,
                  arguments: JSON.stringify(argumentsObject),
                },
              },
            ],
          },
        },
      ],
    });
    return;
  }

  stream(response, {
    choices: [
      {
        delta: {
          content:
            "这是来自模拟模型的回答。它展示了一条可核对的引用 [S1]，并说明资料应经过人工复核。",
        },
      },
    ],
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[mock] listening on ${port}`);
});

