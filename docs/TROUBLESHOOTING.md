# 故障排查

## 网页提示模型未配置

检查 `.env.local` 中的 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL`，然后重启应用。`LLM_BASE_URL` 应是 API 根地址，例如 `https://api.example.com/v1`。

## 工具调用总是失败

将 `TOOL_CALLING_MODE=json` 强制使用 JSON 工具协议。某些兼容端点不接受 `tools`、`tool_choice` 或流式工具调用。

## 联网不可用

检查 `TAVILY_API_KEY`。`GET /api/health` 的 `searchConfigured` 应为 `true`。Tavily 查询会收到用户搜索问题，但不会收到上传文档。

## 扫描件一直失败

运行：

```powershell
pnpm ocr:setup
```

确认 `data/ocr/chi_sim.traineddata` 和 `data/ocr/eng.traineddata` 存在。下载较慢时可重复执行，已存在的语言包会跳过。

## 上传后一直排队

确认 `pnpm dev` 或 `pnpm start` 同时启动了 worker。查看 `/api/health` 的 `worker` 字段；`offline` 表示 worker 未运行或心跳停止。

## 模型返回 400

- 先使用 `TOOL_CALLING_MODE=json`。
- 确认模型名称由供应商支持。
- 确认端点提供 `/chat/completions`。
- 如果启用了 `EMBEDDING_MODEL`，再确认 `/embeddings` 可用；不可用时移除该变量即可回退全文检索。

## 文档有内容但检索不到

先确认文档状态是 `ready`。中文检索同时使用 FTS5 trigram 和二元词组兜底，但 OCR 错字、表格图片和极短关键词仍可能影响命中。可换成更具体的词语重新提问。

## 端口或残留进程

应用只监听 `127.0.0.1`。如果端口被占用，可分别运行：

```powershell
node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3000
node node_modules/tsx/dist/cli.mjs scripts/worker.ts
```

只终止确认属于本项目的 Node 进程。

## 备份与清理

备份整个 `data` 目录即可保存会话、资料、记忆和 SQLite 数据库。删除 `data` 会永久移除这些本地数据；操作前应先关闭应用并自行备份。

