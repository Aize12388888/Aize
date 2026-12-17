import { z } from "zod";
import {
  deleteConversation,
  getConversation,
  renameConversation,
  setConversationMemory,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const conversation = getConversation(id);
  if (!conversation) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  return Response.json(conversation);
}

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    memoryEnabled: z.boolean().optional(),
  })
  .refine((value) => value.title !== undefined || value.memoryEnabled !== undefined);

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  if (!getConversation(id)) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  try {
    const input = patchSchema.parse(await request.json());
    if (input.title) renameConversation(id, input.title);
    if (input.memoryEnabled !== undefined) {
      setConversationMemory(id, input.memoryEnabled);
    }
    return Response.json(getConversation(id));
  } catch {
    return Response.json({ error: "更新内容无效" }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  if (!getConversation(id)) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  deleteConversation(id);
  return new Response(null, { status: 204 });
}

