'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Copy,
  Crosshair,
  Database,
  Globe,
  Layers,
  Loader2,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SettingsModal } from './SettingsModal';
import { getOrCreateWorkspaceId, getStoredModel } from '@/lib/workspace-client';
import { formatRelativeTime } from '@/lib/utils';
import type { ProjectDTO } from '@/lib/types';
import type { SupportedModel } from '@/lib/llm/provider';

const SAMPLE_PROMPTS = [
  {
    title: '团队任务看板 · Cloud DB',
    tag: '全栈持久化',
    prompt:
      '帮我做一个高颜值的团队任务看板（SprintFlow），支持待办/进行中/已完成三列展示、新建任务（标题、优先级、负责人）、一键流转状态、按优先级筛选与搜索，所有任务通过 window.atomsDB 持久化到云端 tasks 集合。',
  },
  {
    title: '个人记账与预算仪表盘 · Recharts',
    tag: '图表 + 云存储',
    prompt:
      '做一个现代极简风格的个人记账与预算仪表盘，顶部展示本月总支出/剩余预算/笔数统计卡，包含 Recharts 分类支出柱状图、新增支出表单（金额、分类、备注、日期）和可删除的明细列表，数据通过 window.atomsDB 持久化到 expenses 集合。',
  },
  {
    title: 'AI 产品发布页 + 真实候补表单',
    tag: '落地页 + 表单落库',
    prompt:
      '为一款下一代 AI 开发者工具打造极具设计感的产品发布落地页：Hero 首屏、核心特性 Bento 网格、定价卡片，以及一个真实可用的“抢先体验候补名单”表单（提交姓名、邮箱、团队规模后通过 window.atomsDB 写入 waitlist 集合并实时展示当前已加入人数）。',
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
      setError(err instanceof Error ? err.message : '网络异常，请检查数据库连接');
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
    <div className="min-h-screen bg-zinc-50 flex flex-col">
      {/* Navbar */}
      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-zinc-950 text-white flex items-center justify-center font-bold text-xs tracking-tight shadow-xs">
              A
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-zinc-950">
                DeepNoema Atoms
              </span>
              <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-100 text-[11px] font-medium text-indigo-700">
                Multi-Agent Studio
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              免登录即用 · 云端持久化
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition"
            >
              <Settings className="w-3.5 h-3.5" />
              {preferredModel === 'gemini-3.1-pro-preview' ? 'Gemini 3.1 Pro' : 'Gemini 3.5 Flash'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        {/* Hero Section */}
        <section className="space-y-6">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3 py-1 rounded-full border border-zinc-200 bg-white text-xs text-zinc-600 shadow-2xs">
              <span className="inline-flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-indigo-600" /> Mike · Emma · Alex 协同
              </span>
              <span className="text-zinc-300">|</span>
              <span className="inline-flex items-center gap-1">
                <Crosshair className="w-3.5 h-3.5 text-indigo-600" /> Visual Editor
              </span>
              <span className="text-zinc-300">|</span>
              <span className="inline-flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-indigo-600" /> Mini Cloud DB
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950">
              用自然语言，召唤智能体团队构建真实应用
            </h1>
            <p className="text-sm text-zinc-500 leading-relaxed">
              从需求规划、多文件流式编码、零延迟可视化点选修改，到云端数据持久化与一键原子发布，一站式跑通。
            </p>
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={handleStartBuild}
            className="max-w-3xl mx-auto rounded-2xl border border-zinc-200 bg-white shadow-lg shadow-zinc-200/50 p-4 space-y-3 focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10 transition"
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
              placeholder="描述你想构建的网页应用（例如：做一个带云端数据持久化的团队任务看板或个人记账仪表盘）..."
              className="w-full text-sm text-zinc-900 placeholder:text-zinc-400 resize-none focus:outline-none leading-relaxed"
            />

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 bg-zinc-50">
                  <button
                    type="button"
                    onClick={() => setMode('team')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                      mode === 'team' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Team Mode (Emma + Alex)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('fast')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                      mode === 'fast' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    Fast Mode
                  </button>
                </div>

                {mode === 'team' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={requireApproval}
                      onChange={(e) => setRequireApproval(e.target.checked)}
                      className="rounded border-zinc-300 accent-indigo-600"
                    />
                    <span>构建前先确认规划</span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={!prompt.trim() || creating}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-zinc-950 text-white text-xs font-medium hover:bg-zinc-800 transition disabled:opacity-35 shadow-xs"
              >
                {creating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                )}
                {creating ? '正在初始化工作台...' : '开始构建'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          {/* Quick Prompt Cards */}
          <div className="max-w-3xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SAMPLE_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => setPrompt(item.prompt)}
                className="text-left p-3.5 rounded-xl border border-zinc-200 bg-white hover:border-indigo-300 hover:shadow-sm transition space-y-1.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 group-hover:text-indigo-700 transition">
                    {item.title}
                  </span>
                </div>
                <span className="inline-block px-1.5 py-0.5 rounded bg-zinc-100 text-[10px] font-medium text-zinc-600">
                  {item.tag}
                </span>
                <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
                  {item.prompt}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Featured Pre-Seeded Projects */}
        {featuredProjects.length > 0 && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">精选预置案例 · 免等待秒体验</h2>
                <p className="text-xs text-zinc-500">
                  已预置多文件源码、Cloud DB 云端数据与独立发布链接，可直接进入测试 Visual Editor 与版本回滚
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {featuredProjects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-4 flex flex-col justify-between gap-4 hover:border-indigo-300 hover:shadow-sm transition"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-900">{p.title}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-[11px] font-mono text-zinc-600">
                          v{p.latestVersion ?? 1}
                        </span>
                        {p.slug && p.publishedSnapshotId && (
                          <Link
                            href={`/s/${p.slug}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium hover:bg-emerald-100"
                          >
                            <Globe className="w-3 h-3" />
                            在线版
                          </Link>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-zinc-500 leading-relaxed line-clamp-2">
                      {p.description || '内置真实云端持久化数据的交互式全栈应用案例'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100">
                    <Link
                      href={`/project/${p.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition"
                    >
                      打开工作台
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                    <button
                      type="button"
                      disabled={cloningId === p.id}
                      onClick={() => handleClone(p.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition disabled:opacity-50"
                    >
                      {cloningId === p.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      克隆副本自由改
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* My Recent Projects */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">我的最近项目</h2>
              <p className="text-xs text-zinc-500">
                免注册自动绑定匿名工作区并实时存储至 Neon PostgreSQL，刷新页面不丢失
              </p>
            </div>
          </div>

          {loadingList ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              正在加载工作区项目...
            </div>
          ) : myProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-200 bg-white/70 p-8 text-center text-xs text-zinc-500">
              还没有自己创建的项目，直接在上方输入想法或点击精选案例的「克隆副本」即可开始！
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {myProjects.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-zinc-200 bg-white p-4 flex flex-col justify-between gap-3 hover:border-zinc-300 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/project/${p.id}`}
                        className="text-sm font-semibold text-zinc-900 hover:text-indigo-600 truncate"
                      >
                        {p.title}
                      </Link>
                      <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                        v{p.latestVersion ?? 0}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 line-clamp-2">
                      {p.description || '点击进入工作台继续迭代'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-[11px] text-zinc-400">
                    <span>{formatRelativeTime(p.updatedAt)}</span>
                    <div className="flex items-center gap-2">
                      {p.slug && p.publishedSnapshotId && (
                        <Link
                          href={`/s/${p.slug}`}
                          target="_blank"
                          className="text-emerald-600 hover:underline font-medium"
                        >
                          已上线
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id)}
                        className="p-1 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="删除项目"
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
      </main>

      <footer className="border-t border-zinc-200/70 bg-white py-4 px-6 text-center text-xs text-zinc-400">
        DeepNoema Atoms Studio · Built with Next.js, Gemini &amp; Neon PostgreSQL
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChange={(model) => setPreferredModel(model)}
      />
    </div>
  );
}
