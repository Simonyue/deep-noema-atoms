'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  Download,
  Eye,
  GitBranch,
  Globe,
  History,
  Loader2,
  RotateCcw,
  Settings,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { AgentPipelineBar } from './AgentPipelineBar';
import { SandboxPreview } from './SandboxPreview';
import { CodeWorkbench } from './CodeWorkbench';
import { SandboxTerminalPanel } from './SandboxTerminalPanel';
import { StoragePanel } from './StoragePanel';
import { PlanCard } from './PlanCard';
import { PublishModal } from './PublishModal';
import { SettingsModal } from './SettingsModal';
import { Tooltip } from './Tooltip';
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

const ROUTE_LABELS: Record<WorkflowRoute, string> = {
  build: '新建 SOP',
  edit: '增量修改',
  ask: '代码答疑',
  visual_edit: 'Visual 精修',
  fix_error: 'QA 修复',
};

export function WorkspaceClient({ projectId }: WorkspaceClientProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [project, setProject] = useState<ProjectDTO | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotDTO[]>([]);
  const [activeSnapshotId, setActiveSnapshotId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [storageCount, setStorageCount] = useState(0);
  const [storageRefreshSignal, setStorageRefreshSignal] = useState(0);
  const [previewReloadSignal, setPreviewReloadSignal] = useState(0);

  // Backend Sandbox Build State
  const [isBuildingSandbox, setIsBuildingSandbox] = useState(false);
  const [liveBuildLogs, setLiveBuildLogs] = useState<string[]>([]);
  const [sandboxBuildError, setSandboxBuildError] = useState<SandboxErrorContext | null>(null);

  // Workbench UI state
  const [activeTab, setActiveTab] = useState<'preview' | 'code' | 'terminal' | 'storage'>('preview');
  const [inspectMode, setInspectMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedElementContext | null>(null);
  const [hasActiveError, setHasActiveError] = useState(false);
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
      setStorageCount(Object.values(counts).reduce((a, b) => a + b, 0));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '网络异常');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, live.summaryText, live.askText, live.fileProgress.length]);

  const activeSnapshot =
    snapshots.find((s) => s.id === activeSnapshotId) || snapshots[0] || null;
  const activeFiles: ProjectFile[] = activeSnapshot?.files ?? [];

  /**
   * Triggers a real backend Firecracker/Vite sandbox build for the given snapshot
   * and streams real terminal logs via SSE.
   */
  const runBackendSandboxBuild = useCallback(
    async (targetSnapshotId: string) => {
      setIsBuildingSandbox(true);
      setLiveBuildLogs([]);
      setSandboxBuildError(null);

      try {
        const res = await fetch(`/api/projects/${projectId}/sandbox/build`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ snapshotId: targetSnapshotId }),
        });

        if (!res.ok || !res.body) {
          const errJson = await res.json().catch(() => ({}));
          setSandboxBuildError({
            phase: 'compile',
            message: errJson.error || `后端沙箱构建请求失败 (${res.status})`,
          });
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';

          for (const raw of chunks) {
            const line = raw.trim();
            if (!line.startsWith('data:')) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (evt.type === 'sandbox_log' && evt.line) {
                setLiveBuildLogs((prev) => [...prev, String(evt.line)]);
              } else if (evt.type === 'sandbox_built' && evt.snapshot) {
                setSnapshots((prev) =>
                  prev.map((s) => (s.id === evt.snapshot.id ? evt.snapshot : s))
                );
                setSandboxBuildError(null);
              } else if (evt.type === 'sandbox_error') {
                if (evt.snapshot) {
                  setSnapshots((prev) =>
                    prev.map((s) => (s.id === evt.snapshot.id ? evt.snapshot : s))
                  );
                }
                if (evt.error) {
                  setSandboxBuildError(evt.error as SandboxErrorContext);
                }
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch (err) {
        setSandboxBuildError({
          phase: 'compile',
          message: err instanceof Error ? err.message : '后端沙箱连接失败',
        });
      } finally {
        setIsBuildingSandbox(false);
      }
    },
    [projectId]
  );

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
      setSandboxBuildError(null);
      setIsStreaming(true);
      setLive(INITIAL_LIVE);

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
      let newSnapshotToBuild: string | null = null;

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
              setStorageRefreshSignal((n) => n + 1);
            } else if (evt.type === 'summary_delta') {
              setLive((prev) => ({ ...prev, summaryText: prev.summaryText + evt.text }));
            } else if (evt.type === 'done') {
              if (evt.snapshot) {
                setSnapshots((prev) => [evt.snapshot!, ...prev]);
                setActiveSnapshotId(evt.snapshot.id);
                setActiveTab('preview');
                newSnapshotToBuild = evt.snapshot.id;
              }
              if (evt.projectTitle) {
                setProject((prev) =>
                  prev && prev.title === '未命名应用'
                    ? { ...prev, title: evt.projectTitle! }
                    : prev
                );
                setTitleDraft((prev) => (prev === '未命名应用' ? evt.projectTitle! : prev));
              }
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
              setStorageRefreshSignal((n) => n + 1);
            } else if (evt.type === 'error') {
              setStreamError(evt.message);
            }
          }
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') {
          setStreamError('已中止生成');
        } else {
          setStreamError(err instanceof Error ? err.message : '请求异常');
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
        setLive(INITIAL_LIVE);
      }

      // Immediately execute real backend sandbox Vite build for the new snapshot
      if (newSnapshotToBuild) {
        await runBackendSandboxBuild(newSnapshotToBuild);
      }
    },
    [isStreaming, mode, projectId, requireApproval, runBackendSandboxBuild]
  );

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
      // ignore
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
      prompt: '按照已确认蓝图构建应用',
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
      await runBackendSandboxBuild(json.snapshot.id);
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
        await runBackendSandboxBuild(json.snapshot.id);
      }
    } finally {
      setRollingBackId(null);
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#f5f5f7]">
        <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-[#f5f5f7] p-6">
        <div className="text-sm font-semibold text-[#1d1d1f]">{loadError || '项目不存在'}</div>
        <Link
          href="/"
          className="px-4 py-2 rounded-full bg-[#1d1d1f] text-white text-xs font-medium hover:bg-zinc-800"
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
    <div className="h-screen flex flex-col bg-[#f5f5f7] text-[#1d1d1f] overflow-hidden">
      {/* ==================== TOP GLASS HEADER ==================== */}
      <header className="h-12 px-3.5 border-b border-black/[0.06] glass-bar flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center justify-center w-7 h-7 rounded-full text-zinc-600 hover:text-[#1d1d1f] hover:bg-black/[0.05] transition shrink-0"
            title="返回首页"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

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
              className="px-2 py-0.5 rounded-lg border border-[#0071e3] bg-white text-xs font-semibold focus:outline-none w-48"
            />
          ) : (
            <button
              onClick={() => setEditingTitle(true)}
              className="text-[13px] font-semibold text-[#1d1d1f] hover:text-[#0071e3] truncate max-w-[200px] sm:max-w-[260px] text-left transition"
              title="点击重命名"
            >
              {project.title}
            </button>
          )}

          {/* Version History Dropdown */}
          {snapshots.length > 0 && (
            <div className="relative">
              <Tooltip content="版本历史与回滚" subtext="可切换查看任意历史快照或一键回滚恢复" side="bottom">
                <button
                  onClick={() => setVersionMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-black/[0.07] bg-white/80 text-[11px] font-mono text-zinc-600 hover:bg-white transition"
                >
                  <History className="w-3 h-3 text-zinc-400" />
                  v{activeSnapshot?.version ?? 1}
                  <ChevronDown className="w-3 h-3 text-zinc-400" />
                </button>
              </Tooltip>

              {versionMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setVersionMenuOpen(false)}
                  />
                  <div className="absolute left-0 mt-1.5 w-76 rounded-2xl border border-black/[0.08] bg-white/95 backdrop-blur-xl shadow-2xl z-40 overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-black/[0.05] text-[11px] font-semibold text-zinc-400">
                      历史快照 ({snapshots.length})
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-black/[0.04]">
                      {snapshots.map((snap, idx) => {
                        const isViewing = snap.id === activeSnapshot?.id;
                        const isLive = snap.id === project.publishedSnapshotId;
                        return (
                          <div
                            key={snap.id}
                            className={`px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs transition ${
                              isViewing ? 'bg-[#0071e3]/[0.06]' : 'hover:bg-zinc-50'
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
                                <span className="font-mono font-semibold text-[#1d1d1f]">
                                  v{snap.version}
                                </span>
                                {isLive && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-medium">
                                    Live
                                  </span>
                                )}
                                <span className="text-[10px] text-zinc-400 ml-auto">
                                  {formatRelativeTime(snap.createdAt)}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {snap.summary}
                              </div>
                            </button>
                            {idx > 0 && (
                              <button
                                type="button"
                                disabled={rollingBackId === snap.id}
                                onClick={() => handleRollback(snap.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-black/[0.08] bg-white text-[11px] text-zinc-700 hover:border-[#0071e3] hover:text-[#0071e3] shrink-0"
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
        <div className="flex items-center gap-1.5 shrink-0">
          <Tooltip content="模型与 API 设置" subtext="切换 Gemini 3.1 Pro / 3.5 Flash 或配置自带 Key" side="bottom">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-black/[0.07] bg-white/80 text-xs text-zinc-600 hover:bg-white transition"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden md:inline font-mono text-[11px]">
                {preferredModel === 'gemini-3.1-pro-preview' ? '3.1 Pro' : '3.5 Flash'}
              </span>
            </button>
          </Tooltip>

          {activeSnapshot && (
            <Tooltip content="导出独立工程 ZIP" subtext="包含完整 Vite + React 配置，下载即可本地运行或部署" side="bottom">
              <a
                href={`/api/projects/${project.id}/export?snapshotId=${activeSnapshot.id}`}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-black/[0.07] bg-white/80 text-xs font-medium text-zinc-700 hover:bg-white transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ZIP</span>
              </a>
            </Tooltip>
          )}

          <Tooltip content="原子发布独立链接" subtext="上线为纯净公网页面 /s/[slug]，与开发态版本隔离" side="bottom">
            <button
              type="button"
              disabled={!activeSnapshot}
              onClick={() => setPublishOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1d1d1f] text-white text-xs font-medium hover:bg-zinc-800 transition active:scale-[0.98] disabled:opacity-40"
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
              <span>{isPublished ? (hasUnpublished ? '更新发布' : '已发布') : '发布'}</span>
            </button>
          </Tooltip>
        </div>
      </header>

      {/* ==================== SPLIT WORKBENCH ==================== */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* LEFT PANE: Observable SOP Pipeline + Multi-Agent Stream */}
        <aside className="w-full lg:w-[400px] xl:w-[436px] h-[44vh] lg:h-full border-b lg:border-b-0 lg:border-r border-black/[0.06] bg-[#f5f5f7] flex flex-col min-h-0 shrink-0">
          <AgentPipelineBar
            isStreaming={isStreaming || isBuildingSandbox}
            activeAgent={isBuildingSandbox ? 'QA' : live.activeAgent}
            activeRoute={live.route}
            messages={messages}
            hasSnapshot={snapshots.length > 0}
            hasActiveError={hasActiveError}
            onQuickAskMike={() => {
              setMode('team');
              setInput('请帮我解释当前应用的代码结构以及数据是如何持久化存储的？');
              inputRef.current?.focus();
            }}
            onFocusEmmaPlan={() => {
              const planEl = document.querySelector('[data-emma-plan]');
              if (planEl) {
                planEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                setMode('team');
                setRequireApproval(true);
                inputRef.current?.focus();
              }
            }}
            onOpenAlexCode={() => {
              setActiveTab((prev) => (prev === 'code' ? 'preview' : 'code'));
            }}
            onRunQaCheck={() => {
              setActiveTab('terminal');
              if (activeSnapshot && !isBuildingSandbox) {
                runBackendSandboxBuild(activeSnapshot.id);
              }
            }}
            onActivateVisualEdit={() => {
              setActiveTab('preview');
              setInspectMode(true);
            }}
            onTogglePlanApproval={() => {
              setMode('team');
              setRequireApproval(true);
              inputRef.current?.focus();
            }}
          />

          {/* Chat Timeline */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 && !isStreaming && (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-zinc-400">
                <Sparkles className="w-5 h-5 text-[#0071e3]/70" />
                <span className="text-xs font-medium text-zinc-500">输入想法开始构建</span>
              </div>
            )}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] space-y-1">
                      {msg.metadata?.selectedElement && (
                        <div className="flex justify-end">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0071e3]/10 text-[#0071e3] text-[11px] font-mono">
                            {msg.metadata.selectedElement.componentName ||
                              `<${msg.metadata.selectedElement.tagName.toLowerCase()}>`}
                          </span>
                        </div>
                      )}
                      {msg.metadata?.errorContext && (
                        <div className="flex justify-end">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-mono">
                            QA Fix · {msg.metadata.errorContext.file || msg.metadata.errorContext.phase}
                          </span>
                        </div>
                      )}
                      <div className="rounded-2xl rounded-tr-md bg-[#0071e3] text-white px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap shadow-xs">
                        {msg.content}
                      </div>
                    </div>
                  </div>
                );
              }

              if (msg.agentName === 'Emma' && msg.metadata?.plan) {
                return (
                  <div key={msg.id} data-emma-plan="true">
                    <PlanCard
                      messageId={msg.id}
                      plan={msg.metadata.plan}
                      status={msg.status}
                      disabled={isStreaming}
                      onApprove={handleApprovePlan}
                      onCancel={handleCancelPlan}
                    />
                  </div>
                );
              }

              if (msg.agentName === 'Mike') {
                return (
                  <div
                    key={msg.id}
                    className="rounded-2xl border border-black/[0.06] bg-white p-3.5 space-y-2 shadow-[0_1px_4px_rgba(0,0,0,0.03)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800 text-[11px] font-semibold">
                          Mike
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                          <GitBranch className="w-3 h-3" />
                          {ROUTE_LABELS[msg.route || 'ask']}
                        </span>
                      </div>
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

              const fileChanges: FileChangeLog[] = msg.metadata?.fileChanges || [];
              const dbInits: DbInitLog[] = msg.metadata?.dbInits || [];
              const suggestions: string[] = msg.metadata?.suggestions || [];
              const isThoughtOpen = Boolean(expandedThoughts[msg.id]);
              const routeKey = msg.route || msg.metadata?.route;

              return (
                <div key={msg.id} className="space-y-1.5">
                  {routeKey && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 border border-black/[0.06] text-[11px] text-zinc-500">
                      <GitBranch className="w-3 h-3 text-[#0071e3]" />
                      <span className="font-medium text-zinc-700">Mike</span>
                      <span>→</span>
                      <span className="font-mono text-[#0071e3]">{ROUTE_LABELS[routeKey]}</span>
                      {msg.metadata?.routeReason && (
                        <span className="text-zinc-400 truncate max-w-[160px]">
                          · {msg.metadata.routeReason}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="rounded-2xl border border-black/[0.06] bg-white p-3.5 space-y-2.5 shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#0071e3]/10 text-[#0071e3] text-[11px] font-semibold">
                        Alex
                      </span>
                      <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                        {formatDuration(msg.metadata?.durationMs)}
                      </span>
                    </div>

                    {msg.metadata?.thought && (
                      <div className="rounded-xl bg-zinc-50/90 border border-black/[0.04]">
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
                          思路
                        </button>
                        {isThoughtOpen && (
                          <div className="px-2.5 pb-2 text-[11px] text-zinc-600 leading-relaxed whitespace-pre-wrap border-t border-black/[0.04] pt-1.5">
                            {msg.metadata.thought}
                          </div>
                        )}
                      </div>
                    )}

                    {fileChanges.length > 0 && (
                      <div className="space-y-1">
                        {fileChanges.map((fc) => (
                          <button
                            key={`${fc.action}:${fc.path}`}
                            type="button"
                            onClick={() => setActiveTab('code')}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-50/90 border border-black/[0.04] hover:border-[#0071e3]/30 text-[11px] font-mono transition"
                          >
                            <span className="flex items-center gap-1.5 text-zinc-700 truncate">
                              <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span className="truncate">{fc.path}</span>
                            </span>
                            {fc.lines ? (
                              <span className="text-emerald-600 shrink-0">+{fc.lines}</span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    )}

                    {dbInits.length > 0 && (
                      <div className="space-y-1">
                        {dbInits.map((d) => (
                          <button
                            key={d.collection}
                            type="button"
                            onClick={() => setActiveTab('storage')}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#0071e3]/[0.06] border border-[#0071e3]/15 text-[11px] font-mono text-[#0071e3] hover:bg-[#0071e3]/10 transition"
                          >
                            <span className="flex items-center gap-1.5">
                              <Database className="w-3 h-3" />
                              {d.collection}
                            </span>
                            <span className="font-semibold">+{d.count}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                      {msg.content}
                    </div>

                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {suggestions.map((s) => (
                          <button
                            key={s}
                            type="button"
                            disabled={isStreaming}
                            onClick={() => sendWorkflowRequest({ prompt: s })}
                            className="px-2.5 py-1 rounded-full border border-black/[0.07] bg-zinc-50 text-[11px] text-zinc-600 hover:border-[#0071e3]/40 hover:text-[#0071e3] hover:bg-[#0071e3]/[0.04] transition disabled:opacity-40"
                          >
                            + {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* LIVE STREAMING ACTIVITY CARD */}
            {isStreaming && (
              <div className="space-y-2">
                {live.route && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-black/[0.07] text-[11px]">
                    <GitBranch className="w-3 h-3 text-[#0071e3]" />
                    <span className="font-semibold text-[#1d1d1f]">Mike</span>
                    <span className="text-zinc-400">→</span>
                    <span className="font-medium text-[#0071e3]">{live.routeReason}</span>
                  </div>
                )}

                <div className="p-[1px] rounded-2xl apple-intelligence-ring">
                  <div className="rounded-[15px] bg-white p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0071e3]" />
                        <span className="text-xs font-semibold text-[#1d1d1f]">
                          {live.activeAgent === 'Emma'
                            ? 'Emma 规划中...'
                            : live.activeAgent === 'Mike'
                              ? 'Mike 回答中...'
                              : live.activeAgent === 'Alex'
                                ? 'Alex 编码中...'
                                : 'Mike 调度中...'}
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
                      <div className="rounded-xl bg-zinc-50 p-2.5 text-[11px] text-zinc-500 leading-relaxed whitespace-pre-wrap">
                        {live.thoughtText}
                      </div>
                    )}

                    {live.fileProgress.length > 0 && (
                      <div className="space-y-1">
                        {live.fileProgress.map((fp) => (
                          <div
                            key={fp.path}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-50 text-[11px] font-mono"
                          >
                            <span className="flex items-center gap-1.5 text-zinc-700 truncate">
                              {fp.done ? (
                                <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                              ) : (
                                <Loader2 className="w-3 h-3 animate-spin text-[#0071e3] shrink-0" />
                              )}
                              <span className="truncate">{fp.path}</span>
                            </span>
                            {fp.lines ? (
                              <span className="text-emerald-600">+{fp.lines}</span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}

                    {live.summaryText && (
                      <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-wrap">
                        {live.summaryText}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Live Backend Sandbox Build Progress Pill */}
            {isBuildingSandbox && (
              <button
                type="button"
                onClick={() => setActiveTab('terminal')}
                className="w-full text-left rounded-2xl border border-[#0071e3]/25 bg-white p-3 space-y-1.5 shadow-xs hover:border-[#0071e3]/50 transition"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#0071e3]">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    后端 Firecracker 沙箱执行 Vite 构建中...
                  </span>
                  <span className="text-[11px] underline">查看终端</span>
                </div>
                {liveBuildLogs.length > 0 && (
                  <div className="text-[11px] font-mono text-zinc-500 truncate">
                    {liveBuildLogs[liveBuildLogs.length - 1]}
                  </div>
                )}
              </button>
            )}

            {streamError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200/80 px-3 py-2 text-xs text-rose-700 flex items-center justify-between gap-2">
                <span>{streamError}</span>
                <button onClick={() => setStreamError('')} className="text-rose-400 hover:text-rose-700">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer Footer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-black/[0.06] bg-white/85 backdrop-blur-md space-y-2 shrink-0"
          >
            {selectedElement && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#0071e3]/[0.08] border border-[#0071e3]/20 text-[11px]">
                <span className="text-[#0071e3] font-mono truncate">
                  {selectedElement.componentName ? `${selectedElement.componentName} · ` : ''}
                  &lt;{selectedElement.tagName.toLowerCase()}&gt;
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedElement(null)}
                  className="text-[#0071e3]/70 hover:text-[#0071e3] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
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
                placeholder={selectedElement ? '描述元素修改要求...' : '输入指令或提问...'}
                className="flex-1 px-3 py-2 rounded-2xl border border-black/[0.08] bg-[#f5f5f7]/70 text-xs text-[#1d1d1f] placeholder:text-zinc-400 resize-none focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/20 focus:border-[#0071e3]/60 transition"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="w-9 h-9 rounded-full bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center transition active:scale-95 shrink-0"
                  title="停止"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="w-9 h-9 rounded-full bg-[#0071e3] text-white hover:bg-[#0077ed] flex items-center justify-center transition active:scale-95 disabled:opacity-30 shrink-0"
                  title="发送"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="inline-flex rounded-full bg-zinc-200/65 p-0.5">
                <Tooltip content="多智能体模式" subtext="自动路由纯问答、蓝图规划与增量编码" side="top">
                  <button
                    type="button"
                    onClick={() => setMode('team')}
                    className={`px-2.5 py-0.5 rounded-full font-medium transition ${
                      mode === 'team' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Team
                  </button>
                </Tooltip>
                <Tooltip content="极速修改模式" subtext="跳过路由与规划，直达 Alex 修改代码" side="top">
                  <button
                    type="button"
                    onClick={() => setMode('fast')}
                    className={`px-2.5 py-0.5 rounded-full font-medium transition ${
                      mode === 'fast' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Fast
                  </button>
                </Tooltip>
              </div>

              <Tooltip content="人工确认规划" subtext="开启后新建应用前可先勾选调整 Emma 的功能清单" side="top">
                <button
                  type="button"
                  onClick={() => setRequireApproval((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition ${
                    requireApproval
                      ? 'bg-amber-50 border-amber-300 text-amber-800 font-medium'
                      : 'border-transparent text-zinc-500 hover:text-zinc-800'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      requireApproval ? 'bg-amber-500' : 'bg-zinc-300'
                    }`}
                  />
                  审阅规划
                </button>
              </Tooltip>
            </div>
          </form>
        </aside>

        {/* RIGHT PANE: Preview / Code / Terminal / Storage */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-black/[0.06] bg-white/90 shrink-0 overflow-x-auto no-scrollbar">
            <div className="inline-flex items-center p-0.5 rounded-full bg-zinc-200/65 shrink-0">
              <Tooltip content="实时交互预览" subtext="加载后端沙箱构建产物，支持原生 localStorage 与点选修改" side="bottom">
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    activeTab === 'preview'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
              </Tooltip>

              <Tooltip content="多文件源码编辑" subtext="查看源码并支持手改保存触发后端沙箱重新构建" side="bottom">
                <button
                  type="button"
                  onClick={() => setActiveTab('code')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    activeTab === 'code'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Code
                  {activeFiles.length > 0 && (
                    <span className="text-[10px] font-mono text-zinc-400">{activeFiles.length}</span>
                  )}
                </button>
              </Tooltip>

              <Tooltip content="后端隔离沙箱终端" subtext="查看 Firecracker 容器构建日志并可直接执行 Shell 命令" side="bottom">
                <button
                  type="button"
                  onClick={() => setActiveTab('terminal')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    activeTab === 'terminal'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <TerminalIcon className="w-3.5 h-3.5" />
                  Terminal
                  {isBuildingSandbox && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0071e3] animate-pulse" />
                  )}
                </button>
              </Tooltip>

              <Tooltip content="应用数据存储视图" subtext="实时查看浏览器 Local Storage 与云端 Cloud DB 数据" side="bottom">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('storage');
                    setStorageRefreshSignal((n) => n + 1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    activeTab === 'storage'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                  Storage
                  <span className="text-[10px] font-mono text-[#0071e3]">{storageCount}</span>
                </button>
              </Tooltip>
            </div>

            {activeSnapshot && snapshots[0] && activeSnapshot.id !== snapshots[0].id && (
              <div className="flex items-center gap-2 text-xs shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-mono">
                  v{activeSnapshot.version}
                </span>
                <button
                  onClick={() => setActiveSnapshotId(snapshots[0].id)}
                  className="text-[#0071e3] hover:underline text-[11px] font-medium"
                >
                  回到最新
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0">
            <div className={activeTab === 'preview' ? 'h-full' : 'hidden'}>
              <SandboxPreview
                projectId={project.id}
                snapshotId={activeSnapshot?.id ?? null}
                files={activeFiles}
                isStreaming={isStreaming}
                isBuildingSandbox={isBuildingSandbox}
                sandboxMeta={activeSnapshot?.sandboxMeta ?? null}
                buildError={sandboxBuildError}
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
                    prompt: `请修复后端沙箱/预览捕获的错误：${err.message}`,
                    errorContext: err,
                  })
                }
                onStorageMutated={() => setStorageRefreshSignal((n) => n + 1)}
                onOpenTerminal={() => setActiveTab('terminal')}
                onErrorStateChange={setHasActiveError}
                externalReloadSignal={previewReloadSignal}
              />
            </div>

            {activeTab === 'code' && (
              <CodeWorkbench
                files={activeFiles}
                streamingFile={live.streamingFile}
                onSaveFiles={(files) => handleSaveSnapshotFiles(files, 'manual_code')}
              />
            )}

            {activeTab === 'terminal' && (
              <SandboxTerminalPanel
                projectId={project.id}
                isBuilding={isBuildingSandbox}
                liveBuildLogs={liveBuildLogs}
                savedBuildLogs={activeSnapshot?.buildLogs}
                sandboxMeta={activeSnapshot?.sandboxMeta}
                onTriggerRebuild={() => {
                  if (activeSnapshot) runBackendSandboxBuild(activeSnapshot.id);
                }}
              />
            )}

            {activeTab === 'storage' && (
              <StoragePanel
                projectId={project.id}
                refreshSignal={storageRefreshSignal}
                onCountChange={setStorageCount}
                onDataMutated={() => setPreviewReloadSignal((n) => n + 1)}
              />
            )}
          </div>
        </main>
      </div>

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
