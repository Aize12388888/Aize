import fs from "node:fs/promises";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import mammoth from "mammoth";
import type { TextPart } from "@/lib/chunking";
import {
  isScannedPage,
  splitMarkdownSections,
} from "@/lib/chunking";
import { config } from "@/lib/config";
import { isUsableImageOcr, ocrImage, recognizeImage } from "./ocr";

export type ExtractionResult = {
  parts: TextPart[];
  pageCount: number;
};

export type ProgressReporter = (progress: number, detail: string) => void;

async function extractPdf(
  filePath: string,
  onProgress: ProgressReporter,
): Promise<ExtractionResult> {
  const data = new Uint8Array(await fs.readFile(filePath));
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
  }).promise;

  if (document.numPages > config.maxPdfPages) {
    throw new Error(
      `PDF 共 ${document.numPages} 页，超过上限 ${config.maxPdfPages} 页`,
    );
  }

  const parts: TextPart[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const extracted = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (!isScannedPage(extracted)) {
      parts.push({ text: extracted, page: pageNumber, section: "" });
    } else {
      onProgress(
        10 + (pageNumber / document.numPages) * 78,
        `本地 OCR 第 ${pageNumber}/${document.numPages} 页`,
      );
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(
        Math.ceil(viewport.width),
        Math.ceil(viewport.height),
      );
      const canvasContext = canvas.getContext("2d");
      await page.render(
        {
          canvasContext,
          viewport,
          canvas: canvas as never,
        } as never,
      ).promise;
      const image = canvas.toBuffer("image/png");
      const text = await ocrImage(image, (progress) => {
        const pageProgress = (pageNumber - 1 + progress) / document.numPages;
        onProgress(10 + pageProgress * 78, `识别第 ${pageNumber} 页文字`);
      });
      if (text) parts.push({ text, page: pageNumber, section: "" });
    }
    if (pageNumber % 2 === 0) {
      onProgress(10 + (pageNumber / document.numPages) * 78, `解析第 ${pageNumber} 页`);
    }
  }
  await document.cleanup();
  if (!parts.length) throw new Error("文档中没有提取到可用文字");
  return { parts, pageCount: document.numPages };
}

async function extractImage(
  filePath: string,
  onProgress: ProgressReporter,
): Promise<ExtractionResult> {
  onProgress(12, "正在本地识别图片文字");
  const image = await fs.readFile(filePath);
  const result = await recognizeImage(image, (progress) => {
    onProgress(12 + progress * 75, `识别图片文字 ${Math.round(progress * 100)}%`);
  });
  if (!result.text) throw new Error("图片中没有识别到文字");
  if (!isUsableImageOcr(result.text, result.confidence)) {
    throw new Error(
      "图片文字太模糊，无法可靠识别。当前版本只会读取图片中的文字，不能理解人物、物体或画面；请上传更清晰的截图，或直接描述图片内容。",
    );
  }
  return {
    parts: [{ text: result.text, page: 1, section: "图片文字" }],
    pageCount: 1,
  };
}

async function extractDocx(
  filePath: string,
  onProgress: ProgressReporter,
): Promise<ExtractionResult> {
  onProgress(20, "正在解析 Word 文档");
  const result = await mammoth.extractRawText({ path: filePath });
  const text = result.value.trim();
  if (!text) throw new Error("Word 文档中没有可用文字");
  return { parts: [{ text, page: 1, section: "正文" }], pageCount: 1 };
}

async function extractPlainText(
  filePath: string,
  markdown: boolean,
): Promise<ExtractionResult> {
  const text = (await fs.readFile(filePath, "utf8")).trim();
  if (!text) throw new Error("文本文件中没有内容");
  return {
    parts: markdown ? splitMarkdownSections(text) : [{ text, page: 1, section: "正文" }],
    pageCount: 1,
  };
}

export async function extractDocument(
  filePath: string,
  mimeType: string,
  onProgress: ProgressReporter,
): Promise<ExtractionResult> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".pdf" || mimeType === "application/pdf") {
    return extractPdf(filePath, onProgress);
  }
  if ([".txt", ".md", ".markdown"].includes(ext)) {
    onProgress(40, "正在读取文本");
    return extractPlainText(filePath, ext !== ".txt");
  }
  if (ext === ".docx") return extractDocx(filePath, onProgress);
  if ([".png", ".jpg", ".jpeg"].includes(ext)) {
    return extractImage(filePath, onProgress);
  }
  throw new Error("不支持该文件格式");
}

