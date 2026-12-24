'use client';

import React, { useState } from 'react';
import { CheckCircle2, Clock, Database, FileCode2, Palette, Play, XCircle } from 'lucide-react';
import type { MessageStatus, ProductPlan } from '@/lib/types';

interface PlanCardProps {
  messageId: string;
  plan: ProductPlan;
  status: MessageStatus;
  disabled?: boolean;
  onApprove?: (messageId: string, editedPlan: ProductPlan) => void;
  onCancel?: (messageId: string) => void;
}

export function PlanCard({
  messageId,
  plan,
  status,
  disabled,
  onApprove,
  onCancel,
}: PlanCardProps) {
  const [features, setFeatures] = useState(plan.features);
  const [userNotes, setUserNotes] = useState(plan.userNotes || '');

  const isWaiting = status === 'awaiting_approval';

  const toggleFeature = (id: string) => {
    if (!isWaiting) return;
    setFeatures((prev) =>
      prev.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f))
    );
  };

  return (
    <div className="rounded-xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-zinc-100 bg-amber-50/40">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold shrink-0">
            Emma · PM
          </span>
          <span className="text-xs font-semibold text-zinc-900 truncate">
            {plan.appName} · 架构与产品蓝图
          </span>
        </div>
        {status === 'awaiting_approval' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-medium shrink-0">
            <Clock className="w-3 h-3" /> 待确认
          </span>
        ) : status === 'cancelled' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-500 text-[11px] font-medium shrink-0">
            <XCircle className="w-3 h-3" /> 已取消
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium shrink-0">
            <CheckCircle2 className="w-3 h-3" /> 已确认
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-3 text-xs">
        <p className="text-zinc-600 leading-relaxed">{plan.summary}</p>

        {/* Design System */}
        <div className="flex items-start gap-2 rounded-lg bg-zinc-50 px-2.5 py-2 border border-zinc-100">
          <Palette className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
          <div className="text-[11px] text-zinc-600 leading-relaxed">
            <span className="font-medium text-zinc-800">视觉基调：</span>
            {plan.designStyle}
          </div>
        </div>

        {/* Features Checklist */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-zinc-500">
            核心功能清单 {isWaiting ? '（可勾选调整范围）' : ''}
          </div>
          <div className="space-y-1">
            {features.map((f) => (
              <label
                key={f.id}
                className={`flex items-start gap-2 rounded-lg px-2 py-1.5 transition ${
                  isWaiting ? 'hover:bg-zinc-50 cursor-pointer' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={f.enabled}
                  disabled={!isWaiting}
                  onChange={() => toggleFeature(f.id)}
                  className="mt-0.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500 accent-indigo-600"
                />
                <div className={f.enabled ? 'text-zinc-800' : 'text-zinc-400 line-through'}>
                  <span className="font-medium">{f.title}</span>
                  {f.description && (
                    <span className="text-zinc-500"> — {f.description}</span>
                  )}
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Cloud DB Collections */}
        {plan.collections.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
              <Database className="w-3 h-3 text-indigo-500" />
              Cloud DB 持久化集合（window.atomsDB）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {plan.collections.map((c) => (
                <div
                  key={c.name}
                  className="px-2 py-1 rounded-md bg-indigo-50/70 border border-indigo-100 text-[11px] font-mono text-indigo-800"
                  title={c.purpose}
                >
                  {c.name}
                  <span className="text-indigo-400 font-sans ml-1">
                    ({c.fields.slice(0, 4).join(', ')})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Planned Files */}
        {plan.plannedFiles.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-zinc-500 pt-1 border-t border-zinc-100">
            <FileCode2 className="w-3 h-3 text-zinc-400 shrink-0" />
            <span>计划文件：</span>
            {plan.plannedFiles.map((file) => (
              <code
                key={file}
                className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 font-mono text-[11px]"
              >
                {file}
              </code>
            ))}
          </div>
        )}

        {/* Human-in-the-loop Approval Controls */}
        {isWaiting && (
          <div className="pt-2.5 border-t border-zinc-100 space-y-2">
            <input
              type="text"
              value={userNotes}
              onChange={(e) => setUserNotes(e.target.value)}
              placeholder="可选：补充额外要求（如配色、布局或删减细节）..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50/50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onCancel?.(messageId)}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={disabled || features.every((f) => !f.enabled)}
                onClick={() =>
                  onApprove?.(messageId, {
                    ...plan,
                    features,
                    userNotes: userNotes.trim() || undefined,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition disabled:opacity-50"
              >
                <Play className="w-3 h-3 fill-current" />
                确认方案，交给 Alex 构建
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
