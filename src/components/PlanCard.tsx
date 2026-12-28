'use client';

import React, { useState } from 'react';
import { CheckCircle2, Clock, Database, FileCode2, HardDrive, Play, XCircle } from 'lucide-react';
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
    <div className="rounded-2xl border border-black/[0.06] bg-white shadow-[0_1px_6px_rgba(0,0,0,0.03)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/[0.05] bg-amber-50/35">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-full bg-amber-100/90 text-amber-800 text-[11px] font-semibold shrink-0">
            Emma
          </span>
          <span className="text-xs font-semibold text-[#1d1d1f] truncate">
            {plan.appName}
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

      <div className="p-3.5 space-y-2.5 text-xs">
        {/* Features Checklist */}
        <div className="space-y-1">
          {features.map((f) => (
            <label
              key={f.id}
              className={`flex items-start gap-2 rounded-lg px-2 py-1 transition ${
                isWaiting ? 'hover:bg-zinc-50 cursor-pointer' : ''
              }`}
            >
              <input
                type="checkbox"
                checked={f.enabled}
                disabled={!isWaiting}
                onChange={() => toggleFeature(f.id)}
                className="mt-0.5 rounded border-zinc-300 accent-[#0071e3]"
              />
              <span className={f.enabled ? 'text-zinc-800 font-medium' : 'text-zinc-400 line-through'}>
                {f.title}
              </span>
            </label>
          ))}
        </div>

        {/* Storage & Files pills */}
        {(plan.storageMode === 'localStorage' || plan.collections.length > 0 || plan.plannedFiles.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-black/[0.05]">
            {plan.storageMode === 'localStorage' && plan.collections.length === 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-mono">
                <HardDrive className="w-3 h-3" />
                localStorage
              </span>
            )}
            {plan.collections.map((c) => (
              <span
                key={c.name}
                title={c.fields.join(', ')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0071e3]/[0.08] text-[#0071e3] text-[11px] font-mono"
              >
                <Database className="w-3 h-3" />
                {c.name}
              </span>
            ))}
            {plan.plannedFiles.map((file) => (
              <span
                key={file}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 text-[11px] font-mono"
              >
                <FileCode2 className="w-3 h-3 text-zinc-400" />
                {file.replace(/^src\//, '')}
              </span>
            ))}
          </div>
        )}

        {isWaiting && (
          <div className="pt-2.5 border-t border-black/[0.05] space-y-2">
            <input
              type="text"
              value={userNotes}
              onChange={(e) => setUserNotes(e.target.value)}
              placeholder="补充意见（可选）..."
              className="w-full px-3 py-1.5 rounded-full border border-black/[0.08] bg-zinc-50/70 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0071e3]/20"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onCancel?.(messageId)}
                className="px-3 py-1.5 rounded-full border border-black/[0.08] text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition disabled:opacity-50"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0071e3] text-white text-xs font-medium hover:bg-[#0077ed] transition disabled:opacity-50"
              >
                <Play className="w-3 h-3 fill-current" />
                确认并构建
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
