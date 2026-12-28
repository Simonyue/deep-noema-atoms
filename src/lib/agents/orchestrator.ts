import { asc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { getDb, messages, projects, snapshots } from '../db';
import {
  getLatestSnapshot,
  mergeFiles,
  seedCollectionIfEmpty,
  toMessageDTO,
  toSnapshotDTO,
} from '../db/helpers';
import {
  DEFAULT_ENGINEER_MODEL,
  FAST_ROUTER_MODEL,
  getLLMProvider,
  sanitizeModel,
  type SupportedModel,
} from '../llm/provider';
import {
  ALEX_SYSTEM_PROMPT,
  EMMA_PLANNER_PROMPT,
  MIKE_ASK_PROMPT,
  MIKE_ROUTER_PROMPT,
  buildAlexUserPrompt,
  buildFilesContextBlock,
} from './prompts';
import { AgentStreamParser } from './xml-parser';
import type {
  AgentName,
  DbInitLog,
  FileChangeLog,
  MessageDTO,
  ProductPlan,
  ProjectFile,
  SSEEvent,
  SandboxErrorContext,
  SelectedElementContext,
  WorkflowRoute,
} from '../types';

export interface RunWorkflowInput {
  projectId: string;
  prompt: string;
  mode: 'team' | 'fast';
  requireApproval: boolean;
  preferredModel?: string;
  apiKey?: string;
  selectedElement?: SelectedElementContext;
  errorContext?: SandboxErrorContext;
  approvedPlan?: {
    planMessageId: string;
    plan: ProductPlan;
  };
  signal?: AbortSignal;
  emit: (event: SSEEvent) => void;
}

function safeParseJson<T>(raw: string): T | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }
}

function buildCompactHistory(rows: (typeof messages.$inferSelect)[]): string {
  const recent = rows.slice(-8);
  if (!recent.length) return '';
  return recent
    .map((m) => {
      const files = m.metadataJson?.fileChanges?.map((f) => `${f.action}:${f.path}`).join(', ');
      const snippet = m.content.slice(0, 220).replace(/\s+/g, ' ');
      return `[${m.agentName}] ${snippet}${files ? ` (files: ${files})` : ''}`;
    })
    .join('\n');
}

export async function runWorkflow(input: RunWorkflowInput): Promise<void> {
  const {
    projectId,
    prompt,
    mode,
    requireApproval,
    preferredModel,
    apiKey,
    selectedElement,
    errorContext,
    approvedPlan,
    signal,
    emit,
  } = input;

  const db = getDb();
  const llm = getLLMProvider();
  const engineerModel: SupportedModel = sanitizeModel(preferredModel, DEFAULT_ENGINEER_MODEL);

  const [projectRow] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!projectRow) {
    emit({ type: 'error', message: '项目不存在' });
    return;
  }

  const latestSnapshot = await getLatestSnapshot(projectId);
  const currentFiles: ProjectFile[] = latestSnapshot?.filesJson ?? [];
  const existingMessages = await db
    .select()
    .from(messages)
    .where(eq(messages.projectId, projectId))
    .orderBy(asc(messages.createdAt));

  const createdMessages: MessageDTO[] = [];

  // Record user message unless resuming an already-created awaiting_approval plan
  if (!approvedPlan) {
    const userMsgId = `msg_${nanoid(10)}`;
    const [insertedUser] = await db
      .insert(messages)
      .values({
        id: userMsgId,
        projectId,
        role: 'user',
        agentName: 'User',
        content: prompt,
        status: 'completed',
        metadataJson: {
          selectedElement,
          errorContext,
        },
      })
      .returning();
    createdMessages.push(toMessageDTO(insertedUser));
  } else {
    // Mark Emma's pending plan message as approved with user's edited plan
    await db
      .update(messages)
      .set({
        status: 'approved',
        metadataJson: {
          route: 'build',
          plan: approvedPlan.plan,
        },
      })
      .where(eq(messages.id, approvedPlan.planMessageId));
  }

  // ==================== STEP 1: MIKE ROUTER ====================
  let route: WorkflowRoute = 'build';
  let routeReason = '新建应用全流程';

  if (errorContext) {
    route = 'fix_error';
    routeReason = 'QA 报错定向修复';
  } else if (selectedElement) {
    route = 'visual_edit';
    routeReason = `精准修改 ${selectedElement.componentName || `<${selectedElement.tagName.toLowerCase()}>`}`;
  } else if (approvedPlan) {
    route = 'build';
    routeReason = '按已确认蓝图开始构建';
  } else if (currentFiles.length === 0) {
    route = 'build';
    routeReason = '空项目初始化构建';
  } else if (mode === 'fast') {
    route = 'edit';
    routeReason = 'Fast 模式直达增量修改';
  } else {
    // Hybrid router: ask Gemini 2.5 Flash to distinguish ask vs build vs edit (<0.8s)
    const routerInput = `Existing files: ${currentFiles.map((f) => f.path).join(', ')}\nUser message: ${prompt}`;
    try {
      const routerRaw = await llm.generateText({
        model: FAST_ROUTER_MODEL,
        systemInstruction: MIKE_ROUTER_PROMPT,
        messages: [{ role: 'user', text: routerInput }],
        temperature: 0,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
        apiKey,
        signal,
      });
      const parsed = safeParseJson<{ route?: WorkflowRoute; reason?: string }>(routerRaw);
      if (parsed?.route && ['ask', 'build', 'edit'].includes(parsed.route)) {
        route = parsed.route;
        routeReason = parsed.reason || routeReason;
      } else {
        route = 'edit';
        routeReason = '多轮增量迭代修改';
      }
    } catch {
      route = 'edit';
      routeReason = '多轮增量迭代修改';
    }
  }

  const agentsForRoute: AgentName[] =
    route === 'ask'
      ? ['Mike']
      : route === 'build' && !approvedPlan && mode === 'team'
        ? ['Mike', 'Emma', 'Alex']
        : route === 'fix_error'
          ? ['QA', 'Alex']
          : ['Mike', 'Alex'];

  emit({ type: 'route', route, reason: routeReason, agents: agentsForRoute });

  // ==================== CHANNEL 1: MIKE ASK (No Code Modification) ====================
  if (route === 'ask') {
    const startTs = Date.now();
    emit({ type: 'agent_start', agent: 'Mike', model: FAST_ROUTER_MODEL });

    let answer = '';
    const askContext =
      `当前项目名称: ${projectRow.title}\n\n` +
      `当前代码文件:\n${buildFilesContextBlock(currentFiles)}\n\n` +
      `用户问题: ${prompt}`;

    for await (const chunk of llm.streamText({
      model: FAST_ROUTER_MODEL,
      systemInstruction: MIKE_ASK_PROMPT,
      messages: [{ role: 'user', text: askContext }],
      temperature: 0.3,
      maxOutputTokens: 2048,
      apiKey,
      signal,
    })) {
      answer += chunk;
      emit({ type: 'ask_delta', text: chunk });
    }

    const [mikeMsg] = await db
      .insert(messages)
      .values({
        id: `msg_${nanoid(10)}`,
        projectId,
        role: 'assistant',
        agentName: 'Mike',
        route: 'ask',
        content: answer.trim(),
        status: 'completed',
        metadataJson: {
          route: 'ask',
          routeReason,
          model: FAST_ROUTER_MODEL,
          durationMs: Date.now() - startTs,
        },
      })
      .returning();

    createdMessages.push(toMessageDTO(mikeMsg));
    emit({ type: 'done', messages: createdMessages });
    return;
  }

  // ==================== CHANNEL 2A: EMMA PLANNER ====================
  let activePlan: ProductPlan | undefined = approvedPlan?.plan;

  if (route === 'build' && !approvedPlan && mode === 'team') {
    const emmaStart = Date.now();
    const emmaMsgId = `msg_${nanoid(10)}`;
    emit({ type: 'agent_start', agent: 'Emma', model: FAST_ROUTER_MODEL, messageId: emmaMsgId });

    let planRaw = '';
    for await (const chunk of llm.streamText({
      model: FAST_ROUTER_MODEL,
      systemInstruction: EMMA_PLANNER_PROMPT,
      messages: [{ role: 'user', text: prompt }],
      temperature: 0.35,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      apiKey,
      signal,
    })) {
      planRaw += chunk;
      emit({ type: 'plan_delta', text: chunk });
    }

    const parsedPlan = safeParseJson<ProductPlan>(planRaw);
    activePlan = parsedPlan && Array.isArray(parsedPlan.features)
      ? {
          appName: parsedPlan.appName || projectRow.title || 'Atoms App',
          summary: parsedPlan.summary || prompt.slice(0, 80),
          designStyle: parsedPlan.designStyle || '极简现代浅色工作台风格，高对比度卡片层级',
          storageMode: parsedPlan.storageMode || (Array.isArray(parsedPlan.collections) && parsedPlan.collections.length > 0 ? 'cloudDB' : 'localStorage'),
          features: parsedPlan.features.map((f, idx) => ({
            id: f.id || `f${idx + 1}`,
            title: f.title || `核心功能 ${idx + 1}`,
            description: f.description || '',
            enabled: f.enabled !== false,
          })),
          collections: parsedPlan.storageMode === 'localStorage'
            ? []
            : Array.isArray(parsedPlan.collections)
              ? parsedPlan.collections
              : [],
          plannedFiles:
            Array.isArray(parsedPlan.plannedFiles) && parsedPlan.plannedFiles.length > 0
              ? parsedPlan.plannedFiles
              : ['src/App.tsx'],
        }
      : {
          appName: projectRow.title || 'Atoms App',
          summary: prompt.slice(0, 80),
          designStyle: '现代精致 SaaS 界面，清晰排版与响应式布局',
          features: [{ id: 'f1', title: '核心交互应用', description: prompt, enabled: true }],
          collections: [],
          plannedFiles: ['src/App.tsx'],
        };

    const [emmaMsg] = await db
      .insert(messages)
      .values({
        id: emmaMsgId,
        projectId,
        role: 'assistant',
        agentName: 'Emma',
        route: 'build',
        content: activePlan.summary,
        status: requireApproval ? 'awaiting_approval' : 'approved',
        metadataJson: {
          route: 'build',
          routeReason,
          model: FAST_ROUTER_MODEL,
          durationMs: Date.now() - emmaStart,
          plan: activePlan,
        },
      })
      .returning();

    createdMessages.push(toMessageDTO(emmaMsg));

    if (activePlan.appName && (projectRow.title === '未命名应用' || projectRow.title === 'Untitled App')) {
      await db
        .update(projects)
        .set({ title: activePlan.appName, description: activePlan.summary, updatedAt: new Date() })
        .where(eq(projects.id, projectId));
    }

    emit({
      type: 'plan_ready',
      messageId: emmaMsgId,
      plan: activePlan,
      requiresApproval: requireApproval,
    });

    // Human-in-the-loop pause: wait for user approval in DB
    if (requireApproval) {
      emit({
        type: 'done',
        messages: createdMessages,
        projectTitle: activePlan.appName,
      });
      return;
    }
  }

  // ==================== CHANNEL 2B/3/4/5: ALEX FULL-STACK ENGINEER ====================
  const alexStart = Date.now();
  const alexMsgId = `msg_${nanoid(10)}`;
  emit({ type: 'agent_start', agent: 'Alex', model: engineerModel, messageId: alexMsgId });

  const historySummary = buildCompactHistory(existingMessages);
  const alexUserPrompt = buildAlexUserPrompt({
    projectId,
    route,
    userPrompt: prompt,
    files: currentFiles,
    historySummary,
    plan: activePlan,
    selectedElement,
    errorContext,
  });

  const fileChanges: FileChangeLog[] = [];
  const parser = new AgentStreamParser({
    onThoughtDelta: (text) => emit({ type: 'thought_delta', text }),
    onFileStart: (path, action) => emit({ type: 'file_start', path, action }),
    onFileDelta: (path, chunk) => emit({ type: 'file_delta', path, chunk }),
    onFileDone: (op) => {
      const lines = op.action === 'delete' ? 0 : op.content.split('\n').length;
      fileChanges.push({ path: op.path, action: op.action, lines });
      emit({ type: 'file_done', path: op.path, action: op.action, lines });
    },
    onSummaryDelta: (text) => emit({ type: 'summary_delta', text }),
  });

  for await (const chunk of llm.streamText({
    model: engineerModel,
    systemInstruction: ALEX_SYSTEM_PROMPT,
    messages: [{ role: 'user', text: alexUserPrompt }],
    temperature: route === 'fix_error' ? 0.15 : 0.3,
    maxOutputTokens: 24576,
    apiKey,
    signal,
  })) {
    parser.push(chunk);
  }
  parser.flush();

  if (signal?.aborted) {
    emit({ type: 'error', message: '已中止本次生成，当前稳定版本未受影响。' });
    return;
  }

  // Execute any <db_init> seed data writes into Neon Postgres
  const dbInits: DbInitLog[] = [];
  for (const init of parser.dbInits) {
    const insertedCount = await seedCollectionIfEmpty(projectId, init.collection, init.records);
    if (insertedCount > 0) {
      dbInits.push({ collection: init.collection, count: insertedCount });
      emit({ type: 'db_init_done', collection: init.collection, count: insertedCount });
    }
  }

  let savedSnapshotDTO = undefined;
  if (parser.files.length > 0) {
    const nextFiles = mergeFiles(currentFiles, parser.files);
    const nextVersion = (latestSnapshot?.version ?? 0) + 1;
    const snapId = `snap_${nanoid(10)}`;
    const snapSummary =
      parser.summary.trim().split('\n')[0]?.slice(0, 100) ||
      `${routeReason} (v${nextVersion})`;

    const [snapRow] = await db
      .insert(snapshots)
      .values({
        id: snapId,
        projectId,
        version: nextVersion,
        summary: snapSummary,
        source: route === 'fix_error' ? 'qa_fix' : 'agent',
        filesJson: nextFiles,
      })
      .returning();

    savedSnapshotDTO = toSnapshotDTO(snapRow);

    await db
      .update(projects)
      .set({
        updatedAt: new Date(),
        ...(activePlan?.appName && projectRow.title === '未命名应用'
          ? { title: activePlan.appName, description: activePlan.summary }
          : {}),
      })
      .where(eq(projects.id, projectId));
  }

  const finalSummary =
    parser.summary.trim() ||
    (fileChanges.length > 0
      ? `已完成 ${fileChanges.length} 个文件的更新并生成新版本预览。`
      : '未能解析出有效代码变更，请重试或补充更具体的描述。');

  const [alexMsg] = await db
    .insert(messages)
    .values({
      id: alexMsgId,
      projectId,
      role: 'assistant',
      agentName: 'Alex',
      route,
      content: finalSummary,
      status: 'completed',
      snapshotId: savedSnapshotDTO?.id ?? null,
      metadataJson: {
        route,
        routeReason,
        model: engineerModel,
        durationMs: Date.now() - alexStart,
        thought: parser.thought.trim() || undefined,
        fileChanges,
        dbInits,
        suggestions: parser.suggestions,
        selectedElement,
        errorContext,
      },
    })
    .returning();

  createdMessages.push(toMessageDTO(alexMsg));

  emit({
    type: 'done',
    snapshot: savedSnapshotDTO,
    messages: createdMessages,
    suggestions: parser.suggestions,
    projectTitle: activePlan?.appName,
  });
}
