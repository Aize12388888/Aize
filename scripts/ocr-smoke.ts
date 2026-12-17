import fs from "node:fs";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { config } from "../src/lib/config";
import { ocrImage, terminateOcrWorker } from "../src/lib/documents/ocr";

async function main() {
  const canvas = createCanvas(900, 260);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#142821";
  context.font = '56px "Microsoft YaHei", sans-serif';
  context.fillText("Morrow Agent 2026", 48, 100);
  context.font = '44px "Microsoft YaHei", sans-serif';
  context.fillText("本地智能体 OCR 测试", 48, 188);
  const imagePath = path.join(config.dataDir, "ocr-smoke.png");
  fs.writeFileSync(imagePath, canvas.toBuffer("image/png"));

  const text = await ocrImage(fs.readFileSync(imagePath));
  console.log(text);
  await terminateOcrWorker();
}

void main();

