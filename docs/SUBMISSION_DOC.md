# ROOT AI-Native 全栈岗位笔试说明文档 — DeepNoema Atoms Studio

- **在线体验链接**：`https://atoms.deepnoema.com`（免登录即用，已预置 2 个精选全栈案例，也支持自由输入 Prompt 创建新应用）
- **独立发布案例直达**：`https://atoms.deepnoema.com/s/sprintflow` · `https://atoms.deepnoema.com/s/ledgerpulse`
- **GitHub 源码仓库**：https://github.com/Simonyue/deep-noema-atoms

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
- [x] **Multi-Agent 可观测 SOP 流水线与 Apple HIG 交互**：工作台左侧顶部常驻 `Mike → Emma → Alex → QA` 四节点实时状态栏（含 5 通道可展开路由视图），每轮对话持久保留 Mike 路由决策标签；界面遵循 Apple HIG 视觉克制规范（毛玻璃层级、分段控件、微光焦点反馈、最小化解释文案）。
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

## 三、 已预留的可扩展能力、当前用法与演进路径

本项目并非写死逻辑的一次性原型，在代码与数据层已明确预留了 **角色扩展、多级审批、多租户权限、模型与沙箱解耦** 五个关键扩展接口：

### 1. 角色与多智能体工作流扩展
- **代码预留位置**：
  - `src/lib/agents/registry.ts`：定义 `AgentDefinition`、`AGENT_REGISTRY` 注册表与 `WorkflowStepSpec` 流水线步骤契约（含 `parallelGroup` 并行分组字段）。
  - `src/lib/llm/provider.ts`：模型无关的 `LLMProvider` 流式抽象层（当前实现 `GeminiProvider`）。
  - `src/lib/db/schema.ts`：`messages.agent_name` 与 `route` 均为自由文本字段，无数据库 ENUM 锁死。
- **当前怎么用**：工作台默认以 **Team Mode（Mike 路由 → Emma 规划 → Alex 编码 + QA 校验）** 运行，可一键切换 **Fast Mode** 跳过规划直达编码，或右上角切换 `Gemini 3.1 Pro / 3.5 Flash`。
- **后续怎么拓展**：
  - 新增专家角色（如 **Bob 系统架构师**、**Sarah SEO 专家**、**安全审计 Agent**）时，只需在 `AGENT_REGISTRY` 注册角色定义与 Prompt，并将 `orchestrator.ts` 升级为读取 `WorkflowStepSpec[]` 的通用 DAG 执行器即可；
  - 接入 Claude / OpenAI / DeepSeek 或实现 **Race Mode（双模型并行竞速对比）** 时，只需新增对应的 `LLMProvider` Adapter 并给步骤标注相同 `parallelGroup`，前端流式协议与存储层零改动。

### 2. 多级审批流程（Human-in-the-Loop & 发布门禁）
- **代码预留位置**：
  - `src/lib/db/schema.ts`：`messages.status` 已支持状态机（`completed | awaiting_approval | approved | cancelled | error`）+ 弹性 `metadata_json` 持久化审批负载。
  - `src/lib/agents/registry.ts`：`WorkflowStepSpec` 预留了节点级 `requiresApproval` 与 `approvalPermission` 字段。
  - `projects.published_snapshot_id`：线上发布指针与开发态不可变快照 `snapshots` 彻底解耦。
- **当前怎么用**：
  - **规划审批**：在首页或工作台勾选 **「先审规划」** 后发送需求，Emma 输出蓝图卡片后工作流自动落库暂停（刷新页面不丢失），用户可勾选删减功能、追加补充要求，点击「确认方案，交给 Alex 构建」断点续跑；
  - **发布控制**：开发态可反复迭代 `v1 → v2 → v3`，只有主动在「发布上线」弹窗点击更新时，线上 `/s/[slug]` 指针才会原子切换。
- **后续怎么拓展**：
  - 若需升级为企业级多级审批（如 *需求审批 → 数据库 Schema 变更审批 → 代码 Diff 上线审批*、指定审批人/会签/驳回打回），只需新增 `workflow_runs`（流水线运行实例与当前停留节点）和 `approval_tasks`（节点审批记录与审计日志）两张表，无缝复用现有不可变快照与 SSE 推送链路。

### 3. 多租户与细粒度权限（Auth + RBAC + RLS）
- **代码预留位置**：
  - `src/lib/db/schema.ts`：`projects` 表已前置 `workspace_id` 多租户索引字段，`snapshots` / `messages` / `app_records` 均按 `project_id` 级联隔离。
  - `src/lib/auth/context.ts`：已抽离 `WorkspaceRole`（`owner | admin | editor | viewer`）、`PermissionAction`（`project:read | project:write | project:publish | project:rollback | project:approve | db:write`）、`resolveRequestContext()` 与 `assertPermission()` 权限校验契约。
  - `src/app/api/projects/[id]/route.ts`：敏感操作已显式拆分为 `publish / unpublish / rollback / cancel_plan` 语义动作，可直接对接权限点。
- **当前怎么用**：为满足笔试“免登录开箱即用”要求，前端自动生成匿名 `workspaceId` 绑定个人项目列表，`resolveRequestContext()` 在演示模式下默认放行 `owner` 权限；公网防护通过 `src/lib/rate-limit.ts` 的 IP 限流与可选 BYOK 兜底。
- **后续怎么拓展（3 步平滑上生产）**：
  1. **接入身份认证**：引入 Better Auth / NextAuth / Clerk，在 `resolveRequestContext()` 中将匿名 `workspaceId` 替换为服务端 Session 校验出的真实 `userId` 与所属组织 `workspaceId`；
  2. **接入团队 RBAC**：新增 `users`、`workspaces`、`workspace_members(user_id, workspace_id, role)` 三张表，在各 API Route 入口调用 `assertPermission(ctx, action)`（例如仅 `admin/owner` 可执行 `project:publish`、`project:rollback` 与审批决策，`editor` 可迭代开发，`viewer` 仅只读）；
  3. **数据库层兜底**：依托原生 Neon PostgreSQL 开启 **Row-Level Security（RLS）** 策略，按 `workspace_id` 做行级数据隔离。

### 4. 如果继续投入时间的优先级路线图
1. **P0 — 多模型 Race Mode 与代码 Diff 视图**：基于 `LLMProvider` 接入多模型并发对比，并增加每轮增量修改的行级 Diff 审阅。
2. **P0 — 远程微容器沙箱可选引擎（E2B / Daytona）**：依托已解耦的 `Compiler` / `RuntimeBridge` 分层，为复杂全栈项目提供真容器运行时（支持任意 npm 包与自定义服务端 API）。
3. **P1 — 扩展内置云能力与专家角色**：沿用 `RuntimeBridge` 插件模式新增 `window.atomsAuth`（内置登录）与 `window.atomsAI`（应用内免 Key 调模型）；在 `AGENT_REGISTRY` 注册 `Bob` / `Sarah`。
4. **P2 — 企业级多租户与可观测性**：启用上述 Auth + RBAC + RLS 与多级审批，将 `app_records` 升级为每项目独立 Neon Branch，补齐 Token/耗时/构建成功率可观测看板。
