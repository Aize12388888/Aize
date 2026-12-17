import fs from "node:fs/promises";
import path from "node:path";
import {
  addDocument,
  listDocuments,
} from "@/lib/db/repository";
import { config, getUploadsDir } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowedExtensions = new Set([
  ".pdf",
  ".txt",
  ".md",
  ".markdown",
  ".docx",
  ".png",
  ".jpg",
  ".jpeg",
]);

const extensionMimeTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

export async function GET() {
  return Response.json({ documents: listDocuments() });
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "上传请求格式无效" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "请选择一个文件" }, { status: 400 });
  }
  if (file.size > config.maxUploadMb * 1024 * 1024) {
    return Response.json(
      { error: `文件不能超过 ${config.maxUploadMb} MB` },
      { status: 413 },
    );
  }

  const extension = path.extname(file.name).toLowerCase();
  if (!allowedExtensions.has(extension)) {
    return Response.json(
      { error: "仅支持 PDF、TXT、Markdown、DOCX、PNG 和 JPG" },
      { status: 415 },
    );
  }

  const id = crypto.randomUUID();
  const filePath = path.join(getUploadsDir(), `${id}${extension}`);
  await fs.mkdir(getUploadsDir(), { recursive: true });
  await fs.writeFile(filePath, Buffer.from(await file.arrayBuffer()));
  try {
    const document = addDocument({
      id,
      name: file.name.slice(0, 240),
      mimeType: extensionMimeTypes[extension] || file.type || "application/octet-stream",
      size: file.size,
      path: filePath,
    });
    return Response.json({ document }, { status: 202 });
  } catch (error) {
    await fs.unlink(filePath).catch(() => undefined);
    throw error;
  }
}

