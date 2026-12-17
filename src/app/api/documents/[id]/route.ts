import fs from "node:fs/promises";
import {
  deleteDocument,
  getDocument,
} from "@/lib/db/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const document = getDocument(id);
  if (!document) {
    return Response.json({ error: "文档不存在" }, { status: 404 });
  }
  return Response.json({ document });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  if (!getDocument(id)) {
    return Response.json({ error: "文档不存在" }, { status: 404 });
  }
  let filePath: string | null;
  try {
    filePath = deleteDocument(id);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "无法删除文档" },
      { status: 409 },
    );
  }
  if (filePath) await fs.unlink(filePath).catch(() => undefined);
  return new Response(null, { status: 204 });
}

