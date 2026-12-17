import { z } from "zod";
import { runAgent } from "@/lib/agent/orchestrator";
import type { ChatEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(20_000),
  documentIds: z.array(z.string().uuid()).max(12).optional(),
});

function encodeEvent(encoder: TextEncoder, event: ChatEvent): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(request: Request) {
  let input: z.infer<typeof requestSchema>;
  try {
    input = requestSchema.parse(await request.json());
  } catch {
    return Response.json(
      { error: "请求格式无效，消息不能为空且不能超过 20000 字" },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  let streamClosed = false;
  let serverErrorSent = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: ChatEvent) => {
        if (streamClosed) return;
        if (event.type === "error") serverErrorSent = true;
        try {
          controller.enqueue(encodeEvent(encoder, event));
        } catch {
          streamClosed = true;
        }
      };

      void runAgent({
        conversationId: input.conversationId,
        message: input.message,
        documentIds: input.documentIds,
        emit: send,
        signal: request.signal,
      })
        .catch((error: unknown) => {
          if (
            error instanceof Error &&
            (error.name === "AbortError" || request.signal.aborted)
          ) {
            return;
          }
          if (!serverErrorSent) {
            send({
              type: "error",
              code: "REQUEST_FAILED",
              message:
                error instanceof Error ? error.message : "请求处理失败",
              retryable: true,
            });
          }
        })
        .finally(() => {
          if (!streamClosed) {
            streamClosed = true;
            controller.close();
          }
        });
    },
    cancel() {
      streamClosed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

