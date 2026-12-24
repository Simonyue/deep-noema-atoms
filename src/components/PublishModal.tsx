'use client';

import React, { useState, useEffect } from 'react';
import { X, Globe, Copy, Check, ExternalLink, Loader2, PowerOff, Rocket } from 'lucide-react';
import type { ProjectDTO, SnapshotDTO } from '@/lib/types';

interface PublishModalProps {
  open: boolean;
  onClose: () => void;
  project: ProjectDTO;
  activeSnapshot: SnapshotDTO | null;
  snapshots: SnapshotDTO[];
  onUpdated: (project: ProjectDTO) => void;
}

export function PublishModal({
  open,
  onClose,
  project,
  activeSnapshot,
  snapshots,
  onUpdated,
}: PublishModalProps) {
  const [slug, setSlug] = useState(project.slug || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setSlug(project.slug || '');
      setError('');
      setCopied(false);
    }
  }, [open, project.slug]);

  if (!open) return null;

  const publishedSnap = snapshots.find((s) => s.id === project.publishedSnapshotId);
  const isPublished = Boolean(project.publishedSnapshotId && project.slug);
  const hasUnpublishedChanges =
    isPublished && activeSnapshot && project.publishedSnapshotId !== activeSnapshot.id;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const liveUrl = project.slug ? `${origin}/s/${project.slug}` : '';

  const handlePublish = async () => {
    if (!activeSnapshot) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish',
          snapshotId: activeSnapshot.id,
          slug: slug.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '发布失败');
        return;
      }
      onUpdated(json.project);
      setSlug(json.project.slug || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : '网络错误');
    } finally {
      setLoading(false);
    }
  };

  const handleUnpublish = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unpublish' }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || '下线失败');
        return;
      }
      onUpdated(json.project);
    } catch (e) {
      setError(e instanceof Error ? e.message : '网络错误');
    } finally {
      setLoading(false);
    }
  };

  const copyLink = async () => {
    if (!liveUrl) return;
    await navigator.clipboard.writeText(liveUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-zinc-900">原子发布与独立部署</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Status Banner */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isPublished ? 'bg-emerald-500' : 'bg-zinc-300'
                  }`}
                />
                {isPublished
                  ? `已在线运行 · 线上版本 v${publishedSnap?.version ?? '?'}`
                  : '尚未发布到公网链接'}
              </div>
              <p className="text-[11px] text-zinc-500">
                {hasUnpublishedChanges
                  ? `当前工作区预览的是 v${activeSnapshot?.version}，点击更新即可原子切换线上版本。`
                  : '线上发布指针与开发态解耦，后续在工作区继续迭代不会破坏已上线版本。'}
              </p>
            </div>
            {isPublished && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-medium shrink-0">
                LIVE
              </span>
            )}
          </div>

          {/* Slug input */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700">自定义独立访问短链（可选）</label>
            <div className="flex items-center rounded-lg border border-zinc-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500">
              <span className="px-3 py-2 bg-zinc-50 border-r border-zinc-200 text-xs font-mono text-zinc-500 shrink-0">
                /s/
              </span>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="例如 my-kanban（留空自动生成）"
                className="flex-1 px-3 py-2 text-xs font-mono text-zinc-900 focus:outline-none"
              />
            </div>
          </div>

          {/* Live Link Box */}
          {isPublished && liveUrl && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
              <div className="text-[11px] font-medium text-indigo-900">公开访问地址（纯净无工作台壳，连通 Cloud DB）</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-100 text-xs font-mono text-zinc-800 truncate">
                  {liveUrl}
                </code>
                <button
                  onClick={copyLink}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-50 shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? '已复制' : '复制'}
                </button>
                <a
                  href={liveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 shrink-0"
                >
                  打开
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-zinc-100 bg-zinc-50/60">
          {isPublished ? (
            <button
              onClick={handleUnpublish}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
            >
              <PowerOff className="w-3.5 h-3.5" />
              取消发布
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400">
              {activeSnapshot ? `将发布快照 v${activeSnapshot.version}` : '请先生成应用代码'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 hover:bg-zinc-200/60 transition"
            >
              关闭
            </button>
            <button
              onClick={handlePublish}
              disabled={loading || !activeSnapshot}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              {isPublished
                ? hasUnpublishedChanges
                  ? `更新线上至 v${activeSnapshot?.version}`
                  : '保存短链并重新发布'
                : `一键发布 v${activeSnapshot?.version ?? ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
