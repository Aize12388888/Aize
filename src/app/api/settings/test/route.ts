import { z } from "zod";
import { completeText } from "@/lib/agent/provider";
import { hasValidLocalOrigin } from "@/lib/local-request";
import { searchWeb } from "@/lib/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({ mode: z.enum(["model", "search"]) });

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!hasValidLocalOrigin(request)) {
    return json({ ok: false, message: "请求来源无效" }, 403);
  }

  let mode: z.infer<typeof inputSchema>["mode"];
  try {
    mode = inputSchema.parse(await request.json()).mode;
  } catch {
    return json({ ok: false, message: "测试类型无效" }, 400);
  }

  try {
    if (mode === "model") {
      await completeText(
        [{ role: "user", content: "只回复 OK" }],
        { signal: request.signal },
      );
      return json({ ok: true, message: "模型连接正常" });
    }

    const results = await searchWeb("OpenAI", 1, request.signal);
    return json({
      ok: true,
      message: `联网搜索正常，返回 ${results.length} 条结果`,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        message:
          error instanceof Error ? error.message : "连接测试失败，请检查配置",
      },
      502,
    );
  }
}
