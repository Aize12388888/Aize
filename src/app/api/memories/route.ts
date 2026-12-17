import { z } from "zod";
import {
  getMemorySettings,
  listMemories,
  setSetting,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({
    enabled: getMemorySettings(),
    memories: listMemories(true),
  });
}

const patchSchema = z.object({ enabled: z.boolean() });

export async function PATCH(request: Request) {
  try {
    const input = patchSchema.parse(await request.json());
    setSetting("auto_memory", String(input.enabled));
    return Response.json({ enabled: input.enabled });
  } catch {
    return Response.json({ error: "记忆设置无效" }, { status: 400 });
  }
}

