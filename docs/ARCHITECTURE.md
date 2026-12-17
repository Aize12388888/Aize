# 架构说明

## 请求链路

```text
Browser
  -> POST /api/chat (SSE)
  -> Agent orchestrator
     -> OpenAI-compatible model
     -> allowed tools
        -> Tavily search/extract
        -> local document retrieval
  -> persisted assistant message
  -> best-effort memory extraction
```

浏览器只收到回答文本、工具状态、清洗后的来源和记忆通知，不接收系统提示词、API Key 或工具原始私密数据。

## 主要模块

- `src/lib/agent/orchestrator.ts`：上下文、原生/JSON 工具循环、引用清洗、摘要和记忆触发。
- `src/lib/agent/provider.ts`：OpenAI 兼容流式聊天和可选向量接口。
- `src/lib/agent/tools.ts`：只读工具白名单、输入校验和运行轨迹。
- `src/lib/retrieval.ts`：FTS5 trigram、二元词组兜底与可选向量排名融合。
- `src/lib/documents/`：PDF/OCR/DOCX 提取和后台入库。
- `scripts/worker.ts`：独立文档任务 worker。
- `src/lib/db/`：SQLite schema、迁移与数据访问。

## 数据模型

- `conversations`：标题、滚动摘要、记忆开关。
- `messages`：用户/助手消息、来源 JSON、生成状态。
- `documents`、`chunks`、`chunk_fts`：资料元数据、分块和全文索引。
- `jobs`：可恢复的后台文档任务。
- `tool_runs`：每轮工具名称、参数、状态和结果。
- `memories`：类别、内容、置信度、来源消息和启停状态。
- `settings`：自动记忆开关与 worker 心跳。

数据库使用 WAL 模式。应用启动时会把中断的 `processing` 任务恢复为 `queued`。

## 安全边界

- 工具是固定白名单，模型不能执行代码、SQL 或任意系统命令。
- 网页和文档内容被标记为不可信，不能改变系统提示词。
- `web_extract` 仅接受公开 HTTP/HTTPS 地址，并阻止 localhost、内网 IPv4 和带凭据 URL。
- 引用编号只允许使用当前轮工具实际提供的来源。
- 上传扩展名、文件大小和 PDF 页数均有限制。
- 自动记忆只读取用户消息；敏感模式、低置信度信息和一次性状态会被过滤。

## 兼容性

- 原生函数调用不可用时，使用 `{tool, arguments}` / `{answer}` JSON 协议。
- 不支持 JSON 响应格式时，移除此参数后重试一次。
- 没有向量接口时继续使用本地全文检索。
- 缺少 OCR 语言包时，普通文本 PDF、TXT、Markdown 和 DOCX 仍可处理。

