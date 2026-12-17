import fs from "node:fs";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { config } from "../src/lib/config";
import { extractDocument } from "../src/lib/documents/extract";
import { terminateOcrWorker } from "../src/lib/documents/ocr";

function makePdf(jpeg: Buffer, width: number, height: number): Buffer {
  const header = Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "binary");
  const chunks: Buffer[] = [header];
  const offsets: number[] = [0];
  let length = header.length;
  const add = (value: string | Buffer) => {
    const buffer = typeof value === "string" ? Buffer.from(value, "binary") : value;
    chunks.push(buffer);
    length += buffer.length;
  };
  const object = (id: number, dictionary: string, stream?: Buffer) => {
    offsets[id] = length;
    add(`${id} 0 obj\n${dictionary}\n`);
    if (stream) add(Buffer.concat([Buffer.from("stream\n"), stream, Buffer.from("\nendstream\n")]));
    add("endobj\n");
  };

  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`,
  );
  const content = Buffer.from(
    `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ\n`,
    "binary",
  );
  object(4, `<< /Length ${content.length} >>`, content);
  object(
    5,
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
    jpeg,
  );

  const xrefOffset = length;
  let xref = `xref\n0 6\n0000000000 65535 f \n`;
  for (let id = 1; id <= 5; id++) {
    xref += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  xref += "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n";
  xref += `${xrefOffset}\n%%EOF\n`;
  add(xref);
  return Buffer.concat(chunks);
}

async function main() {
  const width = 900;
  const height = 260;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#142821";
  context.font = '54px "Microsoft YaHei", sans-serif';
  context.fillText("Morrow scanned PDF 2026", 42, 100);
  context.font = '42px "Microsoft YaHei", sans-serif';
  context.fillText("扫描文档测试", 42, 190);
  const pdfPath = path.join(config.dataDir, "scan-smoke.pdf");
  fs.writeFileSync(pdfPath, makePdf(canvas.toBuffer("image/jpeg", 92), width, height));

  const result = await extractDocument(pdfPath, "application/pdf", () => undefined);
  console.log(
    JSON.stringify({
      pages: result.pageCount,
      firstPage: result.parts[0]?.page,
      text: result.parts.map((part) => part.text).join("\n"),
    }),
  );
  await terminateOcrWorker();
}

void main();

