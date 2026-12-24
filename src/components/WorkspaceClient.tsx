'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  Download,
  Eye,
  FileCode2,
  Globe,
  History,
  Loader2,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { SandboxPreview } from './SandboxPreview';
import { CodeWorkbench } from './CodeWorkbench';
import { CloudDbPanel } from './CloudDbPanel';
import { PlanCard } from './PlanCard';
import { PublishModal } from './PublishModal';
import { SettingsModal } from './SettingsModal';
import { formatDuration, formatRelativeTime } from '@/lib/utils';
import { getStoredCustomApiKey, getStoredModel } from '@/lib/workspace-client';
import type { SupportedModel } from '@/lib/llm/provider';
import type {
  AgentName,
  DbInitLog,
  FileChangeLog,
  MessageDTO,
  ProductPlan,
  ProjectDTO,
  ProjectFile,
  SSEEvent,
  SandboxErrorContext,
  SelectedElementContext,
  SnapshotDTO,
  WorkflowRoute,
} from '@/lib/types';

interface WorkspaceClientProps {
  projectId: string;
}

interface LiveStreamState {
  route?: WorkflowRoute;
  routeReason?: string;
  activeAgent?: AgentName;
  activeModel?: string;
  askText: string;
  thoughtText: string;
  summaryText: string;
  fileProgress: { path: string; action: 'write' | 'delete'; done: boolean; lines?: number }[];
  streamingFile: string | null;
  dbInits: DbInitLog[];
}

const INITIAL_LIVE: LiveStreamState = {
  askText: '',
  thoughtText: '',
  summaryText: '',
  fileProgress: [],
  streamingFile: null,
  dbInits: [],
};

export function WorkspaceClient({ projectId }: WorkspaceClientProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [project, setProject] = useState<ProjectDTO | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotDTO[]>([]);
  const [activeSnapshotId, setActiveSnapshotId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [dbCount, setDbCount] = useState(0);
  const [dbRefreshSignal, setDbRefreshSignal] = useState(0);

  // Workbench UI state
  const [activeTab, setActiveTab] = useState<'preview' | 'code' | 'db'>('preview');
  const [inspectMode, setInspectMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedElementContext | null>(null);
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  // Chat composer state
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'team' | 'fast'>('team');
  const [requireApproval, setRequireApproval] = useState(false);
  const [preferredModel, setPreferredModel] = useState<SupportedModel>('gemini-3.1-pro-preview');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [live, setLive] = useState<LiveStreamState>(INITIAL_LIVE);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    setPreferredModel(getStoredModel());
  }, []);

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}`);
      if (!res.ok) {
        setLoadError(res.status === 404 ? '未找到该项目' : '加载工作台失败');
        return;
      }
      const json = await res.json();
      setProject(json.project);
      setTitleDraft(json.project.title);
      setSnapshots(json.snapshots || []);
      setActiveSnapshotId(json.snapshots?.[0]?.id ?? null);
      setMessages(json.messages || []);
      const counts: Record<string, number> = json.collectionCounts || {};
      setDbCount(Object.values(counts).reduce((a, b) => a + b, 0));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '网络异常');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Auto-scroll chat timeline on updates
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, live.summaryText, live.askText, live.fileProgress.length]);

  const activeSnapshot =
    snapshots.find((s) => s.id === activeSnapshotId) || snapshots[0] || null;
  const activeFiles: ProjectFile[] = activeSnapshot?.files ?? [];

  const sendWorkflowRequest = useCallback(
    async (payload: {
      prompt: string;
      mode?: 'team' | 'fast';
      requireApproval?: boolean;
      selectedElement?: SelectedElementContext;
      errorContext?: SandboxErrorContext;
      approvedPlan?: { planMessageId: string; plan: ProductPlan };
    }) => {
      if (isStreaming) return;
      const trimmed = payload.prompt.trim();
      if (!trimmed && !payload.approvedPlan) return;

      setStreamError('');
      setIsStreaming(true);
      setLive(INITIAL_LIVE);

      // Optimistic user bubble when not resuming plan
      const tempUserId = `temp_user_${Date.now()}`;
      if (!payload.approvedPlan) {
        setMessages((prev) => [
          ...prev,
          {
            id: tempUserId,
            projectId,
            role: 'user',
            agentName: 'User',
            route: null,
            content: trimmed,
            status: 'completed',
            metadata: {
              selectedElement: payload.selectedElement,
              errorContext: payload.errorContext,
            },
            snapshotId: null,
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.approvedPlan!.planMessageId
              ? {
                  ...m,
                  status: 'approved',
                  metadata: { ...(m.metadata || {}), plan: payload.approvedPlan!.plan },
                }
              : m
          )
        );
      }

      const controller = new AbortController();
      abortRef.current = controller;

      const customKey = getStoredCustomApiKey();
      const modelToUse = getStoredModel();

      try {
        const res = await fetch(`/api/projects/${projectId}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(customKey ? { 'x-gemini-api-key': customKey } : {}),
          },
          body: JSON.stringify({
            prompt: trimmed || '请按照已确认的产品蓝图开始构建应用',
            mode: payload.mode ?? mode,
            requireApproval: payload.requireApproval ?? requireApproval,
            model: modelToUse,
            selectedElement: payload.selectedElement,
            errorContext: payload.errorContext,
            approvedPlan: payload.approvedPlan,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `请求失败 (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('无法读取服务端流');

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';

          for (const rawEvent of chunks) {
            const line = rawEvent.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            let evt: SSEEvent;
            try {
              evt = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            if (evt.type === 'route') {
              setLive((prev) => ({
                ...prev,
                route: evt.route,
                routeReason: evt.reason,
              }));
            } else if (evt.type === 'agent_start') {
              setLive((prev) => ({
                ...prev,
                activeAgent: evt.agent,
                activeModel: evt.model,
              }));
            } else if (evt.type === 'ask_delta') {
              setLive((prev) => ({ ...prev, askText: prev.askText + evt.text }));
            } else if (evt.type === 'plan_ready') {
              setMessages((prev) => [
                ...prev,
                {
                  id: evt.messageId,
                  projectId,
                  role: 'assistant',
                  agentName: 'Emma',
                  route: 'build',
                  content: evt.plan.summary,
                  status: evt.requiresApproval ? 'awaiting_approval' : 'approved',
                  metadata: { plan: evt.plan, route: 'build' },
                  snapshotId: null,
                  createdAt: new Date().toISOString(),
                },
              ]);
            } else if (evt.type === 'thought_delta') {
              setLive((prev) => ({ ...prev, thoughtText: prev.thoughtText + evt.text }));
            } else if (evt.type === 'file_start') {
              setLive((prev) => ({
                ...prev,
                streamingFile: evt.path,
                fileProgress: [
                  ...prev.fileProgress.filter((f) => f.path !== evt.path),
                  { path: evt.path, action: evt.action, done: false },
                ],
              }));
            } else if (evt.type === 'file_done') {
              setLive((prev) => ({
                ...prev,
                streamingFile: null,
                fileProgress: prev.fileProgress.map((f) =>
                  f.path === evt.path ? { ...f, done: true, lines: evt.lines } : f
                ),
              }));
            } else if (evt.type === 'db_init_done') {
              setLive((prev) => ({
                ...prev,
                dbInits: [...prev.dbInits, { collection: evt.collection, count: evt.count }],
              }));
              setDbRefreshSignal((n) => n + 1);
            } else if (evt.type === 'summary_delta') {
              setLive((prev) => ({ ...prev, summaryText: prev.summaryText + evt.text }));
            } else if (evt.type === 'done') {
              if (evt.snapshot) {
                setSnapshots((prev) => [evt.snapshot!, ...prev]);
                setActiveSnapshotId(evt.snapshot.id);
                setActiveTab('preview');
              }
              if (evt.projectTitle) {
                setProject((prev) =>
                  prev && prev.title === '未命名应用'
                    ? { ...prev, title: evt.projectTitle! }
                    : prev
                );
                setTitleDraft((prev) => (prev === '未命名应用' ? evt.projectTitle! : prev));
              }
              // Reconcile messages cleanly from server payload
              setMessages((prev) => {
                const withoutTemp = prev.filter((m) => m.id !== tempUserId);
                const existingIds = new Set(withoutTemp.map((m) => m.id));
                const next = [...withoutTemp];
                for (const m of evt.messages) {
                  if (existingIds.has(m.id)) {
                    const idx = next.findIndex((x) => x.id === m.id);
                    if (idx !== -1) next[idx] = m;
                  } else {
                    next.push(m);
                  }
                }
                return next;
              });
              setSelectedElement(null);
              setDbRefreshSignal((n) => n + 1);
            } else if (evt.type === 'error') {
              setStreamError(evt.message);
            }
          }
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setStreamError('已手动中止本轮生成，上一个稳定版本未受影响。');
        } else {
          setStreamError(err instanceof Error ? err.message : '请求异常');
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
        setLive(INITIAL_LIVE);
      }
    },
    [isStreaming, mode, projectId, requireApproval]
  );

  // Consume initial prompt passed via sessionStorage from Landing page (once only)
  useEffect(() => {
    if (loading || !project || autoTriggeredRef.current) return;
    if (typeof window === 'undefined') return;
    const raw = sessionStorage.getItem(`atoms_pending_prompt_${project.id}`);
    if (!raw) return;
    autoTriggeredRef.current = true;
    sessionStorage.removeItem(`atoms_pending_prompt_${project.id}`);
    try {
      const pending = JSON.parse(raw) as {
        prompt: string;
        mode?: 'team' | 'fast';
        requireApproval?: boolean;
      };
      if (pending.mode) setMode(pending.mode);
      if (typeof pending.requireApproval === 'boolean') {
        setRequireApproval(pending.requireApproval);
      }
      sendWorkflowRequest({
        prompt: pending.prompt,
        mode: pending.mode ?? 'team',
        requireApproval: pending.requireApproval ?? false,
      });
    } catch {
      // ignore malformed session storage
    }
  }, [loading, project, sendWorkflowRequest]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isStreaming) return;
    const promptText = input.trim();
    const sel = selectedElement || undefined;
    setInput('');
    sendWorkflowRequest({ prompt: promptText, selectedElement: sel });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleApprovePlan = (messageId: string, editedPlan: ProductPlan) => {
    sendWorkflowRequest({
      prompt: '按照我确认后的蓝图构建应用',
      approvedPlan: { planMessageId: messageId, plan: editedPlan },
    });
  };

  const handleCancelPlan = async (messageId: string) => {
    await fetch(`/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel_plan', messageId }),
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, status: 'cancelled' } : m))
    );
  };

  const handleSaveTitle = async () => {
    setEditingTitle(false);
    if (!project || !titleDraft.trim() || titleDraft.trim() === project.title) return;
    const res = await fetch(`/api/projects/${projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: titleDraft.trim() }),
    });
    if (res.ok) {
      const json = await res.json();
      setProject(json.project);
    }
  };

  const handleSaveSnapshotFiles = async (
    updatedFiles: ProjectFile[],
    source: 'manual_code' | 'visual_instant',
    summary?: string
  ) => {
    const res = await fetch(`/api/projects/${projectId}/snapshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: updatedFiles, source, summary }),
    });
    if (res.ok) {
      const json = await res.json();
      setSnapshots((prev) => [json.snapshot, ...prev]);
      setActiveSnapshotId(json.snapshot.id);
    }
  };

  const handleRollback = async (snapId: string) => {
    setRollingBackId(snapId);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rollback', snapshotId: snapId }),
      });
      if (res.ok) {
        const json = await res.json();
        setSnapshots((prev) => [json.snapshot, ...prev]);
        setActiveSnapshotId(json.snapshot.id);
        setVersionMenuOpen(false);
      }
    } finally {
      setRollingBackId(null);
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-3 bg-zinc-50 text-zinc-500">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
        <span className="text-xs">正在加载工作台与历史快照...</span>
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-zinc-50 p-6">
        <div className="text-sm font-semibold text-zinc-900">{loadError || '项目不存在'}</div>
        <Link
          href="/"
          className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800"
        >
          返回首页
        </Link>
      </div>
    );
  }

  const isPublished = Boolean(project.publishedSnapshotId && project.slug);
  const hasUnpublished =
    isPublished && activeSnapshot && project.publishedSnapshotId !== activeSnapshot.id;

  return (
    <div className="h-screen flex flex-col bg-zinc-50 overflow-hidden">
      {/* ==================== TOP HEADER ==================== */}
      <header className="h-13 px-3.5 border-b border-zinc-200 bg-white flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">工作区</span>
          </Link>

          <span className="text-zinc-300">/</span>

          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleSaveTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(project.title);
                  setEditingTitle(false);
                }
              }}
              className="px-2 py-0.5 rounded border border-indigo-400 text-xs font-semibold text-zinc-900 focus:outline-none w-48"
            />
          ) : (
            <button
              onClick={() => setEditingTitle(true)}
              className="text-xs sm:text-sm font-semibold text-zinc-900 hover:text-indigo-600 truncate max-w-[200px] sm:max-w-[260px] text-left"
              title="点击重命名"
            >
              {project.title}
            </button>
          )}

          {/* Version History Dropdown */}
          {snapshots.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setVersionMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 bg-zinc-50 text-xs font-mono text-zinc-700 hover:bg-zinc-100 transition"
              >
                <History className="w-3 h-3 text-zinc-500" />
                v{activeSnapshot?.version ?? 1}
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>

              {versionMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setVersionMenuOpen(false)}
                  />
                  <div className="absolute left-0 mt-1.5 w-80 rounded-xl border border-zinc-200 bg-white shadow-xl z-40 overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-zinc-100 bg-zinc-50 text-[11px] font-semibold text-zinc-500 flex justify-between">
                      <span>不可变版本快照 ({snapshots.length})</span>
                      <span>点击预览或回滚</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100">
                      {snapshots.map((snap, idx) => {
                        const isViewing = snap.id === activeSnapshot?.id;
                        const isLive = snap.id === project.publishedSnapshotId;
                        return (
                          <div
                            key={snap.id}
                            className={`px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs transition ${
                              isViewing ? 'bg-indigo-50/60' : 'hover:bg-zinc-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSnapshotId(snap.id);
                                setVersionMenuOpen(false);
                              }}
                              className="text-left flex-1 min-w-0 space-y-0.5"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-zinc-900">
                                  v{snap.version}
                                </span>
                                {idx === 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-zinc-200/80 text-zinc-700 text-[10px]">
                                    最新
                                  </span>
                                )}
                                {isLive && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-700 text-[10px] font-medium">
                                    已发布
                                  </span>
                                )}
                                <span className="text-[10px] text-zinc-400 ml-auto">
                                  {formatRelativeTime(snap.createdAt)}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {snap.summary || '代码快照'}
                              </div>
                            </button>
                            {idx > 0 && (
                              <button
                                type="button"
                                disabled={rollingBackId === snap.id}
                                onClick={() => handleRollback(snap.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 bg-white text-[11px] text-zinc-700 hover:border-indigo-400 hover:text-indigo-700 shrink-0"
                                title="基于该版本创建最新快照恢复"
                              >
                                {rollingBackId === snap.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3 h-3" />
                                )}
                                回滚
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs text-zinc-600 hover:bg-zinc-50 transition"
            title="切换 Gemini 模型 / 自带 API Key"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden md:inline font-mono text-[11px]">
              {preferredModel === 'gemini-3.1-pro-preview' ? '3.1 Pro' : '3.5 Flash'}
            </span>
          </button>

          {activeSnapshot && (
            <a
              href={`/api/projects/${project.id}/export?snapshotId=${activeSnapshot.id}`}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition"
              title="下载可本地运行的 Vite + React 工程压缩包"
            >
              <Download className="w-3.5 h-3.5" />
              导出 ZIP
            </a>
          )}

          <button
            type="button"
            disabled={!activeSnapshot}
            onClick={() => setPublishOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition disabled:opacity-40"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPublished
                  ? hasUnpublished
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
                  : 'bg-zinc-400'
              }`}
            />
            <Globe className="w-3.5 h-3.5" />
            {isPublished ? (hasUnpublished ? '更新发布' : '已发布') : '发布上线'}
          </button>
        </div>
      </header>

      {/* ==================== SPLIT WORKBENCH ==================== */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT PANE: Multi-Agent Chat & Timeline */}
        <aside className="w-full lg:w-[410px] xl:w-[450px] h-[44vh] lg:h-full border-b lg:border-b-0 lg:border-r border-zinc-200 bg-zinc-50/70 flex flex-col min-h-0 shrink-0">
          {/* Timeline Scroll Area */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            {messages.length === 0 && !isStreaming && (
              <div className="rounded-xl border border-dashed border-zinc-300 bg-white/80 p-5 text-center space-y-2">
                <Sparkles className="w-5 h-5 text-indigo-500 mx-auto" />
                <div className="text-xs font-semibold text-zinc-800">Atoms Multi-Agent 团队已就绪</div>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  Mike 负责意图路由与问答，Emma 负责产品与数据蓝图规划，Alex 负责流式多文件编码。输入想法即可开始！
                </p>
              </div>
            )}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] space-y-1.5">
                      {msg.metadata?.selectedElement && (
                        <div className="flex justify-end">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[11px] font-mono">
                            Visual Editor ·{' '}
                            {msg.metadata.selectedElement.componentName ||
                              `<${msg.metadata.selectedElement.tagName.toLowerCase()}>`}
                          </span>
                        </div>
                      )}
                      {msg.metadata?.errorContext && (
                        <div className="flex justify-end">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-mono">
                            QA 定向修复 · {msg.metadata.errorContext.file || msg.metadata.errorContext.phase}
                          </span>
                        </div>
                      )}
                      <div className="rounded-2xl rounded-tr-sm bg-zinc-900 text-white px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap shadow-2xs">
                        {msg.content}
                      </div>
                    </div>
                  </div>
                );
              }

              // Emma Plan Card
              if (msg.agentName === 'Emma' && msg.metadata?.plan) {
                return (
                  <PlanCard
                    key={msg.id}
                    messageId={msg.id}
                    plan={msg.metadata.plan}
                    status={msg.status}
                    disabled={isStreaming}
                    onApprove={handleApprovePlan}
                    onCancel={handleCancelPlan}
                  />
                );
              }

              // Mike Ask Bubble
              if (msg.agentName === 'Mike') {
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-800 text-[11px] font-semibold">
                        Mike · Team Lead
                      </span>
                      <span className="text-[11px] text-zinc-400 font-mono">
                        {formatDuration(msg.metadata?.durationMs)}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              // Alex Engineer Card
              const fileChanges: FileChangeLog[] = msg.metadata?.fileChanges || [];
              const dbInits: DbInitLog[] = msg.metadata?.dbInits || [];
              const suggestions: string[] = msg.metadata?.suggestions || [];
              const isThoughtOpen = Boolean(expandedThoughts[msg.id]);

              return (
                <div
                  key={msg.id}
                  className="rounded-xl border border-zinc-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[11px] font-semibold">
                        Alex · Engineer
                      </span>
                      {msg.metadata?.routeReason && (
                        <span className="text-[11px] text-zinc-400 truncate max-w-[160px]">
                          {msg.metadata.routeReason}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                      {formatDuration(msg.metadata?.durationMs)}
                    </span>
                  </div>

                  {/* Collapsible Thought */}
                  {msg.metadata?.thought && (
                    <div className="rounded-lg bg-zinc-50 border border-zinc-100">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedThoughts((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800"
                      >
                        {isThoughtOpen ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        工程思路
                      </button>
                      {isThoughtOpen && (
                        <div className="px-2.5 pb-2 text-[11px] text-zinc-600 leading-relaxed whitespace-pre-wrap border-t border-zinc-100 pt-1.5">
                          {msg.metadata.thought}
                        </div>
                      )}
                    </div>
                  )}

                  {/* File Operations */}
                  {fileChanges.length > 0 && (
                    <div className="space-y-1">
                      {fileChanges.map((fc) => (
                        <button
                          key={`${fc.action}:${fc.path}`}
                          type="button"
                          onClick={() => setActiveTab('code')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-50 border border-zinc-100 hover:border-indigo-200 text-[11px] font-mono transition"
                        >
                          <span className="flex items-center gap-1.5 text-zinc-700 truncate">
                            <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>
                              {fc.action === 'delete' ? 'delete' : 'write'} {fc.path}
                            </span>
                          </span>
                          {fc.lines ? (
                            <span className="text-emerald-600 shrink-0">+{fc.lines}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Cloud DB Init Logs */}
                  {dbInits.length > 0 && (
                    <div className="space-y-1">
                      {dbInits.map((d) => (
                        <button
                          key={d.collection}
                          type="button"
                          onClick={() => setActiveTab('db')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50/60 border border-indigo-100 text-[11px] font-mono text-indigo-900 hover:bg-indigo-50 transition"
                        >
                          <span className="flex items-center gap-1.5">
                            <Database className="w-3 h-3 text-indigo-600" />
                            db_init {d.collection} (Neon Postgres)
                          </span>
                          <span className="text-indigo-600 font-semibold">+{d.count} rows</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Summary */}
                  <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>

                  {/* Follow-up Suggestion Chips */}
                  {suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={isStreaming}
                          onClick={() => sendWorkflowRequest({ prompt: s })}
                          className="px-2.5 py-1 rounded-full border border-zinc-200 bg-zinc-50 text-[11px] text-zinc-600 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50/50 transition disabled:opacity-40"
                        >
                          + {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* LIVE STREAMING ACTIVITY CARD */}
            {isStreaming && (
              <div className="space-y-2.5">
                {live.route && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-[11px]">
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 font-semibold text-zinc-800">
                      Mike
                    </span>
                    <span className="text-zinc-600 truncate">
                      已路由至 <strong className="text-zinc-900">{live.routeReason}</strong>
                    </span>
                  </div>
                )}

                <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      <span className="text-xs font-semibold text-zinc-900">
                        {live.activeAgent === 'Emma'
                          ? 'Emma 正在拆解需求与数据结构...'
                          : live.activeAgent === 'Mike'
                            ? 'Mike 正在分析代码并回答...'
                            : live.activeAgent === 'Alex'
                              ? 'Alex 正在流式编写代码...'
                              : 'Mike 正在分析意图与调度团队...'}
                      </span>
                    </div>
                    {live.activeModel && (
                      <span className="text-[10px] font-mono text-zinc-400">
                        {live.activeModel}
                      </span>
                    )}
                  </div>

                  {live.askText && (
                    <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                      {live.askText}
                    </div>
                  )}

                  {live.thoughtText && (
                    <div className="rounded-lg bg-zinc-50 border border-zinc-100 p-2.5 text-[11px] text-zinc-500 leading-relaxed whitespace-pre-wrap">
                      {live.thoughtText}
                    </div>
                  )}

                  {live.fileProgress.length > 0 && (
                    <div className="space-y-1">
                      {live.fileProgress.map((fp) => (
                        <div
                          key={fp.path}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-50 border border-zinc-100 text-[11px] font-mono"
                        >
                          <span className="flex items-center gap-1.5 text-zinc-700 truncate">
                            {fp.done ? (
                              <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                            ) : (
                              <Loader2 className="w-3 h-3 animate-spin text-indigo-600 shrink-0" />
                            )}
                            <span>
                              {fp.done ? 'write' : 'writing'} {fp.path}
                            </span>
                          </span>
                          {fp.lines ? (
                            <span className="text-emerald-600">+{fp.lines}</span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}

                  {live.dbInits.map((d) => (
                    <div
                      key={d.collection}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-indigo-50 text-[11px] font-mono text-indigo-800"
                    >
                      <span>✓ db_init {d.collection}</span>
                      <span>+{d.count} rows</span>
                    </div>
                  ))}

                  {live.summaryText && (
                    <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                      {live.summaryText}
                    </div>
                  )}
                </div>
              </div>
            )}

            {streamError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-start justify-between gap-2">
                <span>{streamError}</span>
                <button
                  onClick={() => setStreamError('')}
                  className="text-rose-400 hover:text-rose-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer Footer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-zinc-200 bg-white space-y-2 shrink-0"
          >
            {selectedElement && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 text-[11px]">
                <span className="text-indigo-900 truncate">
                  <strong>精准目标：</strong>
                  <code className="font-mono">
                    {selectedElement.componentName ? `${selectedElement.componentName} · ` : ''}
                    &lt;{selectedElement.tagName.toLowerCase()}&gt;
                  </code>{' '}
                  {selectedElement.textContent
                    ? `"${selectedElement.textContent.slice(0, 18)}"`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedElement(null)}
                  className="text-indigo-500 hover:text-indigo-800 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="relative flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder={
                  selectedElement
                    ? '描述你想如何修改这个选中元素（样式、交互、布局）...'
                    : '输入迭代需求、新功能，或直接向 Mike 提问代码逻辑...'
                }
                className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50/60 text-xs text-zinc-900 placeholder:text-zinc-400 resize-none focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="p-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition shrink-0"
                  title="停止生成"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="p-2.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 transition disabled:opacity-35 shrink-0"
                  title="发送 (Enter)"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-md border border-zinc-200 p-0.5 bg-zinc-50">
                  <button
                    type="button"
                    onClick={() => setMode('team')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition ${
                      mode === 'team' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Team
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('fast')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition ${
                      mode === 'fast' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Fast
                  </button>
                </div>

                <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="rounded border-zinc-300 accent-indigo-600"
                  />
                  <span>先审规划</span>
                </label>
              </div>

              <span className="text-zinc-400 hidden sm:inline">支持直接提问代码（不乱改）</span>
            </div>
          </form>
        </aside>

        {/* RIGHT PANE: Preview / Code / Cloud DB */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
          {/* Workbench Tabs */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-zinc-200 bg-zinc-50/70 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'preview'
                    ? 'bg-white text-zinc-900 shadow-2xs border border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('code')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'code'
                    ? 'bg-white text-zinc-900 shadow-2xs border border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Code
                {activeFiles.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-zinc-100 text-zinc-600 text-[10px] font-mono">
                    {activeFiles.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('db')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'db'
                    ? 'bg-white text-zinc-900 shadow-2xs border border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                Cloud DB
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-mono">
                  {dbCount}
                </span>
              </button>
            </div>

            {activeSnapshot && snapshots[0] && activeSnapshot.id !== snapshots[0].id && (
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-medium">
                  正在查看历史快照 v{activeSnapshot.version}
                </span>
                <button
                  onClick={() => setActiveSnapshotId(snapshots[0].id)}
                  className="text-indigo-600 hover:underline text-[11px] font-medium"
                >
                  切回最新 v{snapshots[0].version}
                </button>
              </div>
            )}
          </div>

          {/* Active Tab Content */}
          <div className="flex-1 min-h-0">
            <div className={activeTab === 'preview' ? 'h-full' : 'hidden'}>
              <SandboxPreview
                projectId={project.id}
                files={activeFiles}
                isStreaming={isStreaming}
                inspectMode={inspectMode}
                onToggleInspectMode={setInspectMode}
                selectedElement={selectedElement}
                onSelectElement={setSelectedElement}
                onInstantSaveFiles={(files, summary) =>
                  handleSaveSnapshotFiles(files, 'visual_instant', summary)
                }
                onRequestAiEditForElement={() => {
                  inputRef.current?.focus();
                }}
                onRequestAutoFix={(err) =>
                  sendWorkflowRequest({
                    prompt: `请修复沙箱捕获的错误：${err.message}`,
                    errorContext: err,
                  })
                }
                onDbMutated={() => setDbRefreshSignal((n) => n + 1)}
              />
            </div>

            {activeTab === 'code' && (
              <CodeWorkbench
                files={activeFiles}
                streamingFile={live.streamingFile}
                onSaveFiles={(files) => handleSaveSnapshotFiles(files, 'manual_code')}
              />
            )}

            {activeTab === 'db' && (
              <CloudDbPanel
                projectId={project.id}
                refreshSignal={dbRefreshSignal}
                onCountChange={setDbCount}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <PublishModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        project={project}
        activeSnapshot={activeSnapshot}
        snapshots={snapshots}
        onUpdated={(updated) => setProject(updated)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChange={(model) => setPreferredModel(model)}
      />
    </div>
  );
}
