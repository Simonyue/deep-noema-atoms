# DeepNoema Atoms Studio — 产品架构与实施规划

> **目标**：在 6–8 小时内打造一个可运行、可体验、可扩展的 **Atoms Demo**（`https://atoms.deepnoema.com`），面向 ROOT / AI Native 全栈工程师笔试评估。

---

## 一、 核心定位与评估维度对齐

- **完成度**：免登录即用全栈应用、真实 Multi-Agent 流式代码生成、实时多文件预览、云端持久化、独立发布上线。
- **工程思维**：SOP 驱动的多智能体路由架构、零外部 CDN 浏览器端编译沙箱、不可变快照 + 原子部署指针、防多轮降智的上下文管理。
- **用户体验**：Atoms 风格精致工作台、Visual Editor 所见即所得点选编辑（免 AI 即时改文案 + AI 精准改码）、QA 报错诊断条一键可控修复。
- **创新性与可扩展性**：内置 Mini Atoms Cloud DB（`window.atomsDB` + 实时数据表管理面板）、Agent Registry 插件化注册、LLM Provider 抽象层、沙箱 Compiler/Bridge 解耦。
- **可交付性**：一键发布纯净公网链接 `/s/[slug]`、一键导出可本地运行的 Vite 工程 ZIP、高质量文档与公开 GitHub 仓库。

---

## 二、 完整 Multi-Agent SOP 工作流（5 条路由通道）

由 **Mike（协调官/Router）** 根据规则与轻量意图分类（`gemini-2.5-flash`）动态路由，避免“问个问题也重写全站”或“改个按钮也走全流程”：

1. **`ask`（纯咨询问答）**：Mike 结合当前最新快照代码直接回复疑问，不改代码、不产生冗余版本快照。
2. **`build`（新建/重构应用 Full SOP）**：
   - **Emma（PM & 架构师 · `gemini-2.5-flash`）**：输出结构化蓝图卡片（功能清单、视觉规范、Cloud DB 集合设计、文件拆分计划）。
   - **Human-in-the-Loop 可选确认门禁**：默认直通构建；开启「先审规划」开关后落库暂停（`awaiting_approval`），支持勾选删改功能点、追加备注，确认后再唤醒编码。
   - **Alex（全栈工程师 · `gemini-2.5-pro`）**：基于 XML 流式协议逐文件生成多文件 React+TS+Tailwind 代码，并支持通过 `<db_init>` 幂等写入 Cloud DB 初始种子数据，确保首屏即有真实业务数据。
3. **`edit`（多轮增量迭代）**：读取最新快照代码 + 压缩历史摘要，Alex 仅输出增量变更的 `<file>` Patch，后端合并生成新不可变快照 `vN+1`。
4. **`visual_edit`（亮点 A · Visual Editor 点选编辑）**：
   - *0ms 即时通道*：纯文案修改直接定位源码替换并热更新预览、落库新快照。
   - *AI 精准通道*：携带 React Fiber 组件名、DOM 路径、标签与文案上下文发给 Alex，只精准改动目标组件。
5. **`fix_error`（QA 沙箱探针 + 可控一键修复）**：
   - 前端 `sucrase` 编译校验与运行期 `ErrorBoundary` / `window.onerror` 实时捕获错误（文件、行号、堆栈）。
   - **默认不做后台盲目静默重试**（避免死循环、并发覆盖与黑盒耗时），在预览底部弹出 QA 诊断条，用户点击「一键让 Alex 修复」触发最小化修复 Patch。

---

## 三、 技术栈与全栈数据模型

- **全栈框架**：Next.js 15 (App Router) + TypeScript + Tailwind CSS v4
- **模型引擎**：Google AI Studio 原生 `@google/genai`（`gemini-2.5-flash` + `gemini-2.5-pro`），经由统一 `LLMProvider` 抽象层封装，支持服务端限流与可选 BYOK 兜底
- **零外部 CDN 沙箱**：本地预打包 `react` / `react-dom` / `lucide-react` / `recharts` + `@tailwindcss/browser` 至 `/public/sandbox/`，搭配浏览器端 `sucrase` 毫秒级编译多文件 TSX
- **云数据库**：Neon PostgreSQL（新加坡 `ap-southeast-1`）+ `@neondatabase/serverless` + Drizzle ORM，共 4 张核心表：
  - `projects`（项目元信息、`workspaceId`、`slug`、`publishedSnapshotId`、`isFeatured`）
  - `messages`（多轮对话记录、Agent 角色、规划蓝图与 `awaiting_approval` 状态）
  - `snapshots`（每轮不可变多文件代码快照 `v1, v2...`，支撑回滚与原子发布）
  - `app_records`（通用 JSONB 集合存储，驱动生成应用内置的 `window.atomsDB` 与工作台 `Cloud DB` 面板）

---

## 四、 可扩展性架构预留

1. **Agent Registry (`src/lib/agents/registry.ts`)**：声明式注册新 Agent（如 Bob 架构师、Sarah SEO、Race Mode 并行竞速）。
2. **LLM Provider Adapter (`src/lib/llm/provider.ts`)**：模型无关流式接口，无缝扩展 Claude / OpenAI / DeepSeek。
3. **Sandbox 分层解耦**：`Compiler` 与 `RuntimeBridge` 分离，未来可平滑升级为 WebContainer / E2B 远程微容器，并按插件范式扩展 `atomsAuth` / `atomsAI` SDK。
4. **原子部署模型**：开发态快照与线上 `publishedSnapshotId` 指针解耦，支持开发迭代不影响线上、一键原子更新与秒级回滚。

---

## 五、 部署上线计划（`https://atoms.deepnoema.com`）

1. 本地配置 `.env.local`（Neon `DATABASE_URL` + `GEMINI_API_KEY`），执行 `drizzle-kit push` 建表并 `npm run seed` 写入 2 个精选预置案例。
2. 推送至 GitHub 公开仓库（附 `README.md` 与 `.env.example`）。
3. 导入 Vercel，配置环境变量与 `vercel.json`（新加坡节点 `sin1` 匹配 Neon 区域 + 流式超时配置）。
4. 在 Spaceship 为 `deepnoema.com` 添加 `atoms` 的 CNAME 记录指向 Vercel，自动签发 HTTPS 证书。
5. 无痕浏览器 & 国内移动网络端到端验收后，连同笔试说明文档一并提交。
