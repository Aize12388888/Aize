import fs from "node:fs";
import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";
import { config, getOcrDir } from "@/lib/config";

let workerPromise: Promise<Worker> | null = null;
let progressHandler: ((progress: number) => void) | undefined;

export function isOcrReady(): boolean {
  const languages = config.ocrLanguages.split("+").filter(Boolean);
  return languages.every((language) =>
    fs.existsSync(path.join(getOcrDir(), `${language}.traineddata`)),
  );
}

export type OcrImageResult = {
  text: string;
  confidence: number;
};

export function isUsableImageOcr(text: string, confidence: number): boolean {
  const meaningfulCharacters = text.replace(/[^\p{L}\p{N}]/gu, "").length;
  return confidence >= 35 && meaningfulCharacters >= 4;
}

async function getWorker(onProgress?: (progress: number) => void): Promise<Worker> {
  if (!isOcrReady()) {
    throw new Error(
      "本地 OCR 语言包尚未安装，请先运行 `pnpm ocr:setup`",
    );
  }
  if (!workerPromise) {
    workerPromise = createWorker(
      config.ocrLanguages.split("+").filter(Boolean),
      1,
      {
        langPath: getOcrDir(),
        cachePath: getOcrDir(),
        gzip: true,
        logger: (message) => {
          if (message.status === "recognizing text") {
            progressHandler?.(message.progress || 0);
          }
        },
      },
    );
  }
  return workerPromise;
}

export async function recognizeImage(
  image: Buffer,
  onProgress?: (progress: number) => void,
): Promise<OcrImageResult> {
  progressHandler = onProgress;
  try {
    const worker = await getWorker(onProgress);
    const result = await worker.recognize(image);
    onProgress?.(1);
    return {
      text: result.data.text.trim(),
      confidence: Number(result.data.confidence) || 0,
    };
  } finally {
    progressHandler = undefined;
  }
}

export async function ocrImage(
  image: Buffer,
  onProgress?: (progress: number) => void,
): Promise<string> {
  return (await recognizeImage(image, onProgress)).text;
}

export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  const worker = await workerPromise;
  await worker.terminate();
  workerPromise = null;
}

