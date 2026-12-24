# ROOT AI-Native 全栈岗位笔试说明文档 — DeepNoema Atoms Studio

- **在线体验链接**：`https://atoms.deepnoema.com`（免登录即用，已预置 2 个精选全栈案例，也支持自由输入 Prompt 创建新应用）
- **独立发布案例直达**：`https://atoms.deepnoema.com/s/sprintflow` · `https://atoms.deepnoema.com/s/ledgerpulse`
- **GitHub 源码仓库**：`<待填入你的公开仓库地址>`

---

## 一、 实现思路与关键工程取舍

### 1. 整体思路：复刻 Atoms 的“灵魂”而非单轮代码生成器
Atoms 的核心竞争力在于 **SOP 驱动的多智能体协作（Multi-Agent）+ 可视化直操（Visual Editor）+ 开箱即用的全栈数据与上线能力（Atoms Cloud）**。因此我没有做“单轮 Prompt 吐一段 HTML 塞进 iframe”的浅层 PoC，而是围绕 **可运行、可迭代、可扩展** 搭建了完整全栈原型：

- **5 通道 Multi-Agent 路由工作流**：
  - **Mike（协调官）**：规则 + `gemini-3.5-flash-lite` 轻量意图路由，区分**纯代码问答（`ask`，绝不误触发重写）**、**新建全流程（`build`）**、**多轮增量迭代（`edit`）**、**Visual Editor 局部精修（`visual_edit`）**与**QA 定向修复（`fix_error`）**。
  - **Emma（PM & 架构师）**：快速产出结构化蓝图卡片（功能清单、视觉基调、Cloud DB 集合与文件规划），支持**默认直通**与**「先审规划」Human-in-the-Loop 持久化暂停**两种模式。
  - **Alex（全栈工程师 · `gemini-3.1-pro-preview` / `gemini-3.5-flash`）**：基于自定义 XML 流式协议逐文件流式生成/增量 Patch，并支持通过 `<db_init>` 幂等写入 Cloud DB 初始种子数据，解决数据驱动应用首次预览“空库白板”的尴尬。
  - **QA（沙箱校验器）**：前端实时捕获编译期与运行期错误，给出精准位置与堆栈，由用户触发可控的「一键修复」。

### 2. 四项关键技术取舍

| 决策点 | 选型方案 | 放弃的方案与取舍原因 |
| :--- | :--- | :--- |
| **预览沙箱** | **零外部 CDN 的浏览器端 `sucrase` 多文件编译 + 本地预打包 `vendor.js`（React/Lucide/Recharts）与 `@tailwindcss/browser`** | 放弃 WebContainer（启动耗时 20–40s、COOP/COEP 限制多）及远程 Sandpack bundler（国内访问易超时白屏）。本方案毫秒级编译、100% 掌控 iframe 以便注入 Visual Editor 与 QA 探针。 |
| **LLM 流式协议** | **自定义 XML 标签流式解析（`<thought>` / `<file>` / `<db_init>` / `<summary>`）** | 放弃大 JSON 输出（多文件代码转义进 JSON 极易中途截断或语法解析崩溃），并内置自动剥离偶发 Markdown 代码围栏的容错逻辑。 |
| **报错修复策略** | **精准诊断条 + 用户确认触发「一键让 Alex 修复」** | 放弃后台黑盒静默自动重试，彻底规避修复死循环、误触发打断操作、并发覆盖新改动与不可控 Token 消耗。 |
| **生成应用持久化** | **通用 JSONB Collection 表（`app_records`）+ 自动注入 `window.atomsDB` SDK + 工作台 `Cloud DB` 实时视图** | 放弃为每个项目动态 `CREATE TABLE`（规避 DDL 安全与迁移复杂度），同时让生成的应用拥有真正的云端数据库能力而非纯 `localStorage` 玩具。 |

---

## 二、 当前完成程度

### 已完成（均已端到端跑通并上线）
- [x] **免登录匿名工作区与服务端持久化**：基于 Neon PostgreSQL 4 张表（`projects` / `snapshots` / `messages` / `app_records`）实现项目、对话、版本、业务数据全量持久化。
- [x] **Multi-Agent 流式协作全流程**：Mike 路由与问答、Emma 结构化规划与可选人工审阅门禁（刷新不丢待审状态）、Alex 流式多文件写入与多轮增量 Patch、`<db_init>` 自动灌入云端种子数据。
- [x] **零外部 CDN 沙箱与工程视图**：桌面/平板/手机响应式预览、多文件 Code 编辑器（手改保存热预览）、不可变版本快照切换与一键回滚、QA 报错诊断条一键修复。
- [x] **核心亮点 A — Visual Editor**：支持预览内悬停高亮、React Fiber 组件名识别、**0ms 免 AI 即时改文案** 与 **带组件上下文的 AI 精准局部修改**。
- [x] **核心亮点 C — Mini Atoms Cloud DB + 原子发布与导出**：实时 `Cloud DB` 数据表管理面板（增删查/清空/导出 JSON）、原子化独立发布 `/s/[slug]`（开发态与线上版本解耦、自定义短链、一键下线）、一键导出可本地运行的标准 Vite 工程 ZIP。
- [x] **公网风控与体验兜底**：服务端 IP 滑动窗口限流、右上角模型切换（Gemini 3.1 Pro / 3.5 Flash）与可选自带 API Key（BYOK）、预置 2 个完整精选全栈案例（支持直接打开或一键克隆）。

### 本次刻意未做（时间盒内克制取舍）
- [ ] **账号注册登录与多成员协同权限**：按笔试要求优先保证免注册开箱体验。
- [ ] **Race Mode（多模型并行竞速对比）**：已在 `LLMProvider` 抽象层预留扩展口，因 6–8h 聚焦做深 Visual Editor 与 Cloud DB 暂未在 UI 暴露。
- [ ] **服务端微容器执行任意 npm 包/自定义后端 API**：当前沙箱覆盖 React + Tailwind + Lucide + Recharts 主流前端与内置 Cloud DB 场景。

---

## 三、 如果继续投入时间，扩展规划与优先级判断

已提前在代码中做好 **Agent Registry（`src/lib/agents/registry.ts`）**、**LLM Provider 适配层（`src/lib/llm/provider.ts`）** 与 **Sandbox Compiler/Bridge 解耦**，后续演进按优先级排序：

1. **P0 — 多模型 Race Mode 与 Diff 审阅视图**：基于 `LLMProvider` 接入 Claude / OpenAI / DeepSeek，支持初始构建双路并行竞速预览对比，以及每轮增量修改的代码行级 Diff 视图。
2. **P0 — 远程微容器沙箱升级（E2B / Daytona）**：保留上层工作台与协议不变，将复杂全栈项目的执行引擎可切换为真实容器，支持任意 npm 包安装与自定义后端 Route 生成。
3. **P1 — 扩展更多内置 Atoms Cloud 能力与专家 Agent**：沿用 `RuntimeBridge` 插件范式新增 `window.atomsAuth`（内置登录）与 `window.atomsAI`（免 Key 调大模型）；在 `AGENT_REGISTRY` 中注册 `Bob`（系统架构师）与 `Sarah`（SEO 优化专家）。
4. **P2 — 租户隔离与生产化运维**：将 `app_records` 升级为按项目独立 Neon Branch 隔离，引入用户体系、团队协作、自定义域名绑定与可观测性埋点（Token/耗时/构建成功率看板）。
