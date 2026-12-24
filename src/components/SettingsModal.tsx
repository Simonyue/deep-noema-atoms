'use client';

import React, { useState, useEffect } from 'react';
import { X, KeyRound, Cpu, Check } from 'lucide-react';
import type { SupportedModel } from '@/lib/llm/provider';
import {
  getStoredCustomApiKey,
  getStoredModel,
  setStoredCustomApiKey,
  setStoredModel,
} from '@/lib/workspace-client';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onChange?: (model: SupportedModel, hasCustomKey: boolean) => void;
}

export function SettingsModal({ open, onClose, onChange }: SettingsModalProps) {
  const [model, setModel] = useState<SupportedModel>('gemini-3.1-pro-preview');
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (open) {
      setModel(getStoredModel());
      setApiKey(getStoredCustomApiKey());
      setSaved(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSave = () => {
    setStoredModel(model);
    setStoredCustomApiKey(apiKey);
    onChange?.(model, Boolean(apiKey.trim()));
    setSaved(true);
    setTimeout(() => onClose(), 350);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-zinc-900">模型与 API 设置</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-700">Alex 编码模型（Gemini）</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setModel('gemini-3.1-pro-preview')}
                className={`p-3 rounded-xl border text-left transition ${
                  model === 'gemini-3.1-pro-preview'
                    ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-900">Gemini 3.1 Pro</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">默认 · 高审美与复杂多文件能力</div>
              </button>
              <button
                type="button"
                onClick={() => setModel('gemini-3.5-flash')}
                className={`p-3 rounded-xl border text-left transition ${
                  model === 'gemini-3.5-flash'
                    ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600'
                    : 'border-zinc-200 hover:border-zinc-300'
                }`}
              >
                <div className="text-xs font-semibold text-zinc-900">Gemini 3.5 Flash</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">极速响应 · 适合快速迭代微调</div>
              </button>
            </div>
            <p className="text-[11px] text-zinc-400">
              注：Mike 路由调度与 Emma 需求规划默认使用 Gemini 3.5 Flash Lite 保持极速交互体验。
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700">
              <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
              自带 Google AI Studio API Key（可选 BYOK）
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="留空则默认使用演示站点内置额度..."
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              仅保存在你的浏览器本地 <code className="font-mono">localStorage</code>，通过请求头透传给服务端代理，不写入数据库。填入后可绕过演示环境的 IP 频率限制。
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-100 bg-zinc-50/60">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 hover:bg-zinc-200/60 transition"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition"
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : null}
            {saved ? '已保存' : '保存设置'}
          </button>
        </div>
      </div>
    </div>
  );
}
