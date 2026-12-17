import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const modelSettingsSchema = z.object({
  baseUrl: z.string().trim().max(500),
  apiKey: z.string().trim().max(4096),
  model: z.string().trim().max(200),
  tavilyApiKey: z.string().trim().max(4096).default(""),
});

export type StoredModelSettings = z.infer<typeof modelSettingsSchema>;

export function getModelSettingsPath(dataDir: string): string {
  return path.join(dataDir, "model-settings.json");
}

export function readModelSettingsSync(
  dataDir: string,
): StoredModelSettings | null {
  try {
    const raw = fs.readFileSync(getModelSettingsPath(dataDir), "utf8");
    const parsed = modelSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function writeModelSettings(
  dataDir: string,
  settings: StoredModelSettings,
): Promise<void> {
  await fs.promises.mkdir(dataDir, { recursive: true });
  const destination = getModelSettingsPath(dataDir);
  const temporary = `${destination}.${crypto.randomUUID()}.tmp`;
  await fs.promises.writeFile(temporary, JSON.stringify(settings), {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.promises.rename(temporary, destination);
}
