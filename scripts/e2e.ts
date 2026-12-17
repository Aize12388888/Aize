import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { chromium, expect } from "@playwright/test";

const root = process.cwd();
const temporaryDataDir = path.join(
  os.tmpdir(),
  `morrow-e2e-${crypto.randomUUID()}`,
);
const appPort = 3210;
const mockPort = 4110;
const appUrl = `http://127.0.0.1:${appPort}`;
const children: ChildProcess[] = [];

function start(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout?.on("data", (data) => process.stdout.write(`[e2e] ${data}`));
  child.stderr?.on("data", (data) => process.stderr.write(`[e2e] ${data}`));
  children.push(child);
  return child;
}

async function waitFor(url: string, attempts = 80) {
  for (let index = 0; index < attempts; index++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The development server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  if (!fs.existsSync(path.join(root, ".next", "BUILD_ID"))) {
    throw new Error("请先运行 pnpm build，再执行 pnpm test:e2e");
  }
  fs.mkdirSync(temporaryDataDir, { recursive: true });
  const sharedEnv = {
    ...process.env,
    AGENT_DATA_DIR: temporaryDataDir,
    LLM_BASE_URL: `http://127.0.0.1:${mockPort}`,
    LLM_API_KEY: "e2e-test",
    LLM_MODEL: "mock-model",
    TAVILY_API_KEY: "e2e-test",
    TAVILY_BASE_URL: `http://127.0.0.1:${mockPort}`,
    TOOL_CALLING_MODE: "native",
    MOCK_LLM_PORT: String(mockPort),
  };
  start(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/mock-llm.ts"], sharedEnv);
  await waitFor(`http://127.0.0.1:${mockPort}/health`);
  start(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      String(appPort),
    ],
    sharedEnv,
  );
  await waitFor(`${appUrl}/api/health`);
  start(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "scripts/worker.ts"],
    sharedEnv,
  );

  try {
    browser = await chromium.launch({
      headless: true,
      channel:
        process.env.PLAYWRIGHT_CHANNEL ||
        (process.platform === "win32" ? "msedge" : undefined),
    });
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.addInitScript(() =>
      localStorage.setItem("morrow-privacy-seen", "1"),
    );
    await page.goto(appUrl, { waitUntil: "networkidle" });

    const composer = page.getByRole("textbox", { name: "向耄耋提问" });
    await composer.fill("帮我查一下 Agent 最新动态");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await page
      .locator(".answer-text")
      .getByText(/这是来自模拟模型的回答/)
      .waitFor();
    await page.locator(".inline-sources summary").first().click();
    await page.locator(".inline-source").getByText(/Agent 最新动态/).waitFor();

    await page.getByRole("button", { name: /资料与来源/ }).click();
    await page.locator('.context-panel input[type="file"]').setInputFiles(
      path.join(root, "samples", "demo.txt"),
    );
    await page.getByText("可以提问", { exact: false }).waitFor({
      timeout: 30_000,
    });

    await composer.fill("请根据资料文档概括项目目标");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await expect(page.locator(".message.assistant")).toHaveCount(2);
    const latestAssistant = page.locator(".message.assistant").last();
    await expect(
      latestAssistant.locator(".answer-text").getByText(/这是来自模拟模型的回答/),
    ).toBeVisible();
    await expect(latestAssistant.locator(".inline-sources summary")).toBeVisible();
    await latestAssistant.locator(".inline-sources summary").click();
    await latestAssistant.locator(".inline-source").getByText(/第 1 页/).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.locator(".answer-text").getByText(/这是来自模拟模型的回答/).first().waitFor();
    await page.getByTitle("长期记忆").click();
    await page.getByText("用户偏好简洁、可执行的回答").waitFor();

    console.log(
      "[e2e] chat, web citations, document citations, persistence and memory passed",
    );
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

async function cleanup() {
  for (const child of children.reverse()) {
    if (!child.killed && child.pid) {
      await new Promise<void>((resolve) => {
        const killer =
          process.platform === "win32"
            ? spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
                windowsHide: true,
                stdio: "ignore",
              })
            : spawn("kill", ["-TERM", String(child.pid)], {
                stdio: "ignore",
              });
        killer.once("exit", () => resolve());
        killer.once("error", () => resolve());
      });
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    fs.rmSync(temporaryDataDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 250,
    });
  } catch {
    // A closed child can briefly retain SQLite handles on Windows.
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void cleanup();
  });

