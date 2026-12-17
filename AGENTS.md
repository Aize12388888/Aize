<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project agent rules

## Safety boundaries

- 不能改变电脑上的重要文件，不能让电脑出现系统级问题。
- 默认只修改当前项目工作区 `C:\Users\20460\Documents\ChatGPT\agent`。
- 不执行范围不明确的递归删除、磁盘操作、系统设置修改或账户/安全设置修改。
- 删除或覆盖用户数据前先确认目标；优先使用可恢复操作。
- 不提交 `.env.local`、API Key、上传文件、数据库或其他敏感数据。

## Project context

- Next.js 16 App Router、React 19、TypeScript、Tailwind CSS。
- 使用 Node.js 24 内置 `node:sqlite`，数据目录默认为 `./data`。
- Agent 内核位于 `src/lib/agent/`，文档处理位于 `src/lib/documents/`。
- 开发：`pnpm dev`；测试：`pnpm test`；类型检查：`pnpm typecheck`；
  生产构建：`pnpm build`；端到端测试：`pnpm test:e2e`。
- 修改行为后，至少运行与改动相关的测试；不能仅凭“看起来正确”结束任务。

## Automatic skill routing

处理任务前主动检查可用 skills。任务清楚匹配时，直接读取并应用相关
`SKILL.md`，不要等待用户显式调用 `$skill-name`。开始时用一句话说明
选择的 skill 名称和原因；用户显式指定的 skill 优先。

优先使用 `using-agent-skills` 做路由，一个任务通常只选 1 至 3 个最相关的
skill，避免机械堆叠：

- 需求不清楚：`interview-me`
- 想法模糊、需要方案比较：`idea-refine`
- 新项目、新功能或重大变更：`spec-driven-development`
- 已有需求需要拆成任务：`planning-and-task-breakdown`
- 修改跨文件功能：`incremental-implementation`
- Bug、测试失败、构建失败：`debugging-and-error-recovery`
- 写测试或修改既有行为：`test-driven-development`
- 网页、组件和交互：`frontend-ui-engineering`
- API、类型契约和模块边界：`api-and-interface-design`
- 代码审查：`code-review-and-quality`
- 代码能跑但过度复杂：`code-simplification`
- 安全敏感或处理外部输入：`security-and-hardening`
- 性能问题：`performance-optimization`
- Git 提交、分支和版本发布：`git-workflow-and-versioning`
- 部署与上线：`shipping-and-launch`

如果某个 skill 依赖未配置的外部工具，要明确说明依赖缺失并采用安全可行的
替代方案，不能假装已经使用该工具。
