# 🐱耋

一个只在本机运行的单用户猫猫助手。它支持多轮对话、Tavily 网页检索、PDF/Word/文本/扫描件问答、页码与网页引用、工具进度展示，以及可编辑的自动长期记忆。

## 能力

- OpenAI 兼容的 `/chat/completions` 接口，支持流式回答。
- 原生工具调用；端点不支持时自动回退到受 Zod 校验的 JSON 工具协议。
- Tavily 搜索与正文提取，来源只接受公开 HTTP/HTTPS URL。
- 本地 SQLite 持久化，保存会话、消息、资料、分块、工具轨迹和记忆。
- PDF 文本层优先；扫描页使用 Tesseract.js 本地中英文 OCR。
- DOCX、TXT、Markdown、PNG、JPG 解析。
- FTS5 trigram 与中英文二元词组兜底检索；配置向量模型后支持混合检索。
- 后台文档 worker、任务恢复、处理进度与失败原因。
- 自动记忆，只从用户消息提炼，支持全局开关、编辑、停用和删除。

## 环境要求

- Windows 10/11
- Node.js 24 或更高版本
- pnpm 11 或更高版本
- Playwright；Windows 下默认使用 Microsoft Edge，其他系统使用 Chromium

本项目使用 Node 24 内置的 `node:sqlite` 和 FTS5，因此不需要 Visual Studio C++ 构建工具或 Docker。

## 启动

```powershell
pnpm install
Copy-Item .env.example .env.local
pnpm ocr:setup
pnpm db:migrate
pnpm dev
```

打开 `http://127.0.0.1:3000`。

生产模式：

```powershell
pnpm build
pnpm start
```

`pnpm dev` 和 `pnpm start` 会同时启动 Next.js 与文档 worker。不要在公开网络上监听该应用；当前版本没有登录和多用户隔离。

## 配置

在 `.env.local` 中设置：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `LLM_BASE_URL` | 是 | OpenAI 兼容 API 根地址，通常以 `/v1` 结尾 |
| `LLM_API_KEY` | 是 | 服务端密钥，不会发送到浏览器 |
| `LLM_MODEL` | 是 | 聊天模型名称 |
| `TAVILY_API_KEY` | 联网时必填 | Tavily 搜索 API Key |
| `EMBEDDING_MODEL` | 否 | 兼容 `/embeddings` 的向量模型 |
| `TOOL_CALLING_MODE` | 否 | `auto`、`native` 或 `json`，默认 `auto` |
| `AGENT_DATA_DIR` | 否 | 本地数据目录，默认 `./data` |
| `MAX_UPLOAD_MB` | 否 | 单文件上限，默认 25 |
| `MAX_PDF_PAGES` | 否 | PDF 页数上限，默认 300 |
| `OCR_LANGUAGES` | 否 | 默认 `chi_sim+eng` |

健康状态可查看 `GET /api/health`。缺少模型、搜索密钥或 OCR 包时网页会显示原因。

## 主要接口

- `POST /api/chat`：SSE 流，事件类型为 `conversation`、`delta`、`tool`、`sources`、`memory`、`done`、`error`。
- `GET|POST /api/conversations`
- `GET|PATCH|DELETE /api/conversations/:id`
- `GET|POST /api/documents`
- `GET|DELETE /api/documents/:id`
- `GET|PATCH /api/memories`
- `PATCH|DELETE /api/memories/:id`
- `GET /api/health`

## 测试

```powershell
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm audit --prod --audit-level moderate
```

单元测试覆盖切分、引用、记忆策略、URL 安全和 SQLite 检索。端到端测试使用本地模拟模型与搜索服务，不消耗 API 额度，并验证网页引用、文档引用、刷新恢复和自动记忆。

GitHub Actions 会在推送到 `main` 或创建 Pull Request 时执行类型检查、单元测试、生产构建、安全审计和端到端测试；Dependabot 每周检查 npm 依赖，每月检查 Actions 版本。

首次在其他系统运行端到端测试前，先安装 Chromium：

```powershell
pnpm exec playwright install chromium
```

可用以下命令验证本地 OCR：

```powershell
pnpm ocr:smoke
pnpm ocr:pdf-smoke
```

前者验证图片识别，后者生成无文本层的图片型 PDF，验证页面渲染与 OCR 路径。

## 数据与隐私

- 会话、记忆、上传文件与索引保存在 `%PROJECT%/data`，并已加入 `.gitignore`。
- 用户提示词与命中的文档片段会发送给所配置的模型接口。
- 搜索查询与公开网页内容会发送给 Tavily；文档内容不会发送给搜索服务。
- 删除资料会同时删除本地文件、分块和全文索引。
- 不要在此版本中保存密码、API Key、身份证号、银行卡号等敏感信息。记忆提取器会过滤常见密钥和财务信息，但不能替代人工检查。

更多信息见 [架构说明](docs/ARCHITECTURE.md) 和 [故障排查](docs/TROUBLESHOOTING.md)。

