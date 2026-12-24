'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Copy,
  Globe,
  Kanban,
  Loader2,
  Rocket,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SettingsModal } from './SettingsModal';
import { Tooltip } from './Tooltip';
import { getOrCreateWorkspaceId, getStoredModel } from '@/lib/workspace-client';
import { formatRelativeTime } from '@/lib/utils';
import type { ProjectDTO } from '@/lib/types';
import type { SupportedModel } from '@/lib/llm/provider';

const QUICK_TEMPLATES = [
  {
    title: '团队任务看板',
    badge: 'Cloud DB',
    icon: Kanban,
    prompt:
      '帮我做一个 Apple 极简风格的团队任务看板（SprintFlow），支持待办/进行中/已完成三列流转、新建任务（标题、优先级、负责人）、按优先级筛选与搜索，所有任务通过 window.atomsDB 持久化到云端 tasks 集合。',
  },
  {
    title: '记账与预算仪表盘',
    badge: 'Recharts + DB',
    icon: BarChart3,
    prompt:
      '做一个 Apple 极简风格的个人记账与预算仪表盘，顶部展示本月总支出/剩余预算/笔数统计卡，包含 Recharts 分类支出柱状图、新增支出表单和明细列表，数据通过 window.atomsDB 持久化到 expenses 集合。',
  },
  {
    title: '产品发布页 + 候补表',
    badge: '表单落库',
    icon: Rocket,
    prompt:
      '为一款下一代 AI 工具打造 Apple 风格产品发布落地页：极简 Hero、核心特性 Bento 网格、定价卡片，以及真实的“抢先体验候补名单”表单（提交后通过 window.atomsDB 写入 waitlist 集合并实时显示加入人数）。',
  },
];

export function LandingClient() {
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'team' | 'fast'>('team');
  const [requireApproval, setRequireApproval] = useState(false);
  const [creating, setCreating] = useState(false);
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [featuredProjects, setFeaturedProjects] = useState<ProjectDTO[]>([]);
  const [myProjects, setMyProjects] = useState<ProjectDTO[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [preferredModel, setPreferredModel] = useState<SupportedModel>('gemini-3.1-pro-preview');

  const fetchProjects = useCallback(async (wsId: string) => {
    setLoadingList(true);
    try {
      const res = await fetch(`/api/projects?workspaceId=${encodeURIComponent(wsId)}`);
      if (!res.ok) return;
      const json = await res.json();
      setFeaturedProjects(json.featuredProjects || []);
      setMyProjects(json.myProjects || []);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const wsId = getOrCreateWorkspaceId();
    setWorkspaceId(wsId);
    setPreferredModel(getStoredModel());
    fetchProjects(wsId);
  }, [fetchProjects]);

  const handleStartBuild = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || creating) return;

    setCreating(true);
    setError('');
    try {
      const wsId = workspaceId || getOrCreateWorkspaceId();
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: wsId,
          title: '未命名应用',
          description: text.slice(0, 140),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '创建项目失败');
        return;
      }
      const created: ProjectDTO = json.project;
      sessionStorage.setItem(
        `atoms_pending_prompt_${created.id}`,
        JSON.stringify({ prompt: text, mode, requireApproval })
      );
      router.push(`/project/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络异常');
    } finally {
      setCreating(false);
    }
  };

  const handleClone = async (sourceId: string) => {
    setCloningId(sourceId);
    try {
      const wsId = workspaceId || getOrCreateWorkspaceId();
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId: wsId, cloneFromId: sourceId }),
      });
      if (res.ok) {
        const json = await res.json();
        router.push(`/project/${json.project.id}`);
      }
    } finally {
      setCloningId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    setMyProjects((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col relative overflow-x-hidden">
      {/* Subtle Apple-style ambient top light */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[360px] rounded-full opacity-45 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,113,227,0.18) 0%, rgba(129,140,248,0.14) 45%, transparent 75%)',
        }}
      />

      {/* Frosted Glass Navbar */}
      <header className="sticky top-0 z-20 glass-bar border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-5 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-[9px] bg-[#1d1d1f] text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <span className="text-[14px] font-semibold tracking-tight">DeepNoema Atoms</span>
          </div>

          <Tooltip content="切换 Alex 编码模型或配置自带 API Key" side="bottom">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-black/[0.08] bg-white/80 text-xs font-medium text-zinc-700 hover:bg-white shadow-2xs transition active:scale-[0.98]"
            >
              <Settings className="w-3.5 h-3.5 text-zinc-500" />
              <span>{preferredModel === 'gemini-3.1-pro-preview' ? 'Gemini 3.1 Pro' : 'Gemini 3.5 Flash'}</span>
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-5 pt-14 sm:pt-20 pb-16 space-y-14">
        {/* Hero */}
        <section className="space-y-7">
          <div className="text-center space-y-3">
            <Tooltip
              content="4 角色 Multi-Agent 研发团队"
              subtext="Mike 路由 · Emma 规划 · Alex 编码 · QA 沙箱校验"
              side="bottom"
            >
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 border border-black/[0.06] shadow-2xs text-xs text-zinc-600 cursor-default">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0071e3]" />
                <span>Mike · Emma · Alex · QA</span>
              </div>
            </Tooltip>
            <h1 className="text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-[#1d1d1f]">
              用想法，直接构建应用
            </h1>
          </div>

          {/* Floating Apple-Intelligence Halo Composer */}
          <div className="max-w-2xl mx-auto p-[1.5px] rounded-[22px] apple-intelligence-ring shadow-[0_12px_40px_-12px_rgba(0,0,0,0.12)]">
            <form
              onSubmit={handleStartBuild}
              className="rounded-[20.5px] bg-white/95 backdrop-blur-xl p-4 sm:p-5 space-y-3.5"
            >
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleStartBuild();
                  }
                }}
                placeholder="描述你想创建的应用..."
                className="w-full text-[15px] text-[#1d1d1f] placeholder:text-zinc-400 resize-none focus:outline-none leading-relaxed bg-transparent"
              />

              {error && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/[0.05]">
                <div className="flex items-center gap-2.5">
                  {/* Apple Segmented Control */}
                  <div className="inline-flex rounded-full bg-zinc-200/65 p-0.5 text-xs">
                    <Tooltip content="多智能体协作" subtext="Mike 路由 → Emma 规划蓝图 → Alex 编码" side="top">
                      <button
                        type="button"
                        onClick={() => setMode('team')}
                        className={`px-3 py-1 rounded-full font-medium transition-all ${
                          mode === 'team'
                            ? 'bg-white text-[#1d1d1f] shadow-xs'
                            : 'text-zinc-500 hover:text-zinc-800'
                        }`}
                      >
                        Team
                      </button>
                    </Tooltip>
                    <Tooltip content="极速单步模式" subtext="跳过规划卡片，直接交给 Alex 快速出码" side="top">
                      <button
                        type="button"
                        onClick={() => setMode('fast')}
                        className={`px-3 py-1 rounded-full font-medium transition-all ${
                          mode === 'fast'
                            ? 'bg-white text-[#1d1d1f] shadow-xs'
                            : 'text-zinc-500 hover:text-zinc-800'
                        }`}
                      >
                        Fast
                      </button>
                    </Tooltip>
                  </div>

                  {mode === 'team' && (
                    <Tooltip
                      content="人工确认规划门禁"
                      subtext="开启后 Emma 出完功能清单会暂停，确认勾选后再构建"
                      side="top"
                    >
                      <button
                        type="button"
                        onClick={() => setRequireApproval((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                          requireApproval
                            ? 'bg-amber-50 border-amber-300/80 text-amber-800'
                            : 'bg-transparent border-black/[0.08] text-zinc-500 hover:text-zinc-800'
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
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!prompt.trim() || creating}
                  className="inline-flex items-center gap-1.5 pl-4 pr-3 py-2 rounded-full bg-[#0071e3] text-white text-xs font-medium hover:bg-[#0077ed] transition-all active:scale-[0.97] disabled:opacity-35 shadow-sm"
                >
                  {creating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <span>构建</span>
                      <ArrowUp className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Interactive One-Click Starter Pills */}
          <div className="max-w-2xl mx-auto flex flex-wrap items-center justify-center gap-2">
            {QUICK_TEMPLATES.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setPrompt(item.prompt)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/85 border border-black/[0.07] hover:border-[#0071e3]/40 hover:bg-white shadow-2xs hover:shadow-sm transition-all active:scale-[0.98] text-xs"
                >
                  <Icon className="w-3.5 h-3.5 text-[#0071e3]" />
                  <span className="font-medium text-[#1d1d1f]">{item.title}</span>
                  <span className="text-[11px] text-zinc-400">{item.badge}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Featured Projects */}
        {featuredProjects.length > 0 && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                精选案例
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {featuredProjects.map((p) => (
                <div
                  key={p.id}
                  className="group rounded-2xl border border-black/[0.06] bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_28px_rgba(0,0,0,0.07)] transition-all duration-200 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/project/${p.id}`}
                        className="text-[15px] font-semibold tracking-tight text-[#1d1d1f] group-hover:text-[#0071e3] transition"
                      >
                        {p.title}
                      </Link>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-[11px] font-mono text-zinc-500">
                          v{p.latestVersion ?? 1}
                        </span>
                        {p.slug && p.publishedSnapshotId && (
                          <Link
                            href={`/s/${p.slug}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium hover:bg-emerald-100 transition"
                          >
                            <Globe className="w-3 h-3" />
                            Live
                          </Link>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-zinc-500 line-clamp-1">{p.description}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-black/[0.05]">
                    <Link
                      href={`/project/${p.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0071e3] hover:underline"
                    >
                      打开工作台
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                    <Tooltip content="克隆到我的工作区" subtext="连同代码和云端示例数据一起复制，自由改造" side="top">
                      <button
                        type="button"
                        disabled={cloningId === p.id}
                        onClick={() => handleClone(p.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-100/90 hover:bg-zinc-200/70 text-xs font-medium text-zinc-700 transition active:scale-[0.98] disabled:opacity-50"
                      >
                        {cloningId === p.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        克隆副本
                      </button>
                    </Tooltip>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Projects */}
        {(loadingList || myProjects.length > 0) && (
          <section className="space-y-3.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-1">
              最近项目
            </h2>

            {loadingList ? (
              <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {myProjects.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-black/[0.06] bg-white p-4 shadow-[0_1px_6px_rgba(0,0,0,0.03)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.06)] transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/project/${p.id}`}
                          className="text-sm font-semibold text-[#1d1d1f] hover:text-[#0071e3] truncate transition"
                        >
                          {p.title}
                        </Link>
                        <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                          v{p.latestVersion ?? 0}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 line-clamp-1">
                        {p.description || formatRelativeTime(p.updatedAt)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.05] text-[11px] text-zinc-400">
                      <span>{formatRelativeTime(p.updatedAt)}</span>
                      <div className="flex items-center gap-2">
                        {p.slug && p.publishedSnapshotId && (
                          <Link
                            href={`/s/${p.slug}`}
                            target="_blank"
                            className="text-emerald-600 font-medium hover:underline"
                          >
                            Live
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          className="p-1 rounded-full text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChange={(model) => setPreferredModel(model)}
      />
    </div>
  );
}
