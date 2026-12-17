import { z } from "zod";
import {
  deleteMemory,
  listMemories,
  updateMemory,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const patchSchema = z
  .object({
    content: z.string().trim().min(2).max(400).optional(),
    enabled: z.boolean().optional(),
  })
  .refine((value) => value.content !== undefined || value.enabled !== undefined);

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  if (!listMemories(true).some((memory) => memory.id === id)) {
    return Response.json({ error: "记忆不存在" }, { status: 404 });
  }
  try {
    const input = patchSchema.parse(await request.json());
    updateMemory(id, input);
    return Response.json(listMemories(true).find((memory) => memory.id === id));
  } catch {
    return Response.json({ error: "记忆内容无效" }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  if (!listMemories(true).some((memory) => memory.id === id)) {
    return Response.json({ error: "记忆不存在" }, { status: 404 });
  }
  deleteMemory(id);
  return new Response(null, { status: 204 });
}

