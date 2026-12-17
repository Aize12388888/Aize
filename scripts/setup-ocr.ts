import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
const languages = (process.env.OCR_LANGUAGES || "chi_sim+eng")
  .split("+")
  .filter(Boolean);
const dataDir = path.resolve(process.env.AGENT_DATA_DIR || "./data");
const ocrDir = path.join(dataDir, "ocr");

async function main() {
  await fsp.mkdir(ocrDir, { recursive: true });
  for (const language of languages) {
    const destination = path.join(ocrDir, `${language}.traineddata`);
    if (fs.existsSync(destination)) {
      console.log(`[ocr] ${language} already installed`);
      continue;
    }
    const urls = [
      `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`,
      `https://unpkg.com/@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`,
    ];
    let installed = false;
    for (const url of urls) {
      try {
        console.log(`[ocr] downloading ${language} from ${new URL(url).hostname}...`);
        const response = await fetch(url, {
          signal: AbortSignal.timeout(300_000),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const compressed = Buffer.from(await response.arrayBuffer());
        await fsp.writeFile(destination, gunzipSync(compressed));
        console.log(`[ocr] installed ${destination}`);
        installed = true;
        break;
      } catch (error) {
        console.warn(
          `[ocr] ${new URL(url).hostname} failed: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
      }
    }
    if (!installed) {
      throw new Error(
        `下载 ${language} 失败，请检查网络后重新运行 pnpm ocr:setup`,
      );
    }
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

