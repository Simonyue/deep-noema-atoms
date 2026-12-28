'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Crosshair,
  Loader2,
  Monitor,
  RefreshCw,
  Server,
  Smartphone,
  Sparkles,
  Tablet,
  Wand2,
  X,
} from 'lucide-react';
import { applyInstantTextPatch } from '@/lib/sandbox/instant-edit';
import { Tooltip } from './Tooltip';
import type {
  ProjectFile,
  SandboxBuildMeta,
  SandboxErrorContext,
  SelectedElementContext,
} from '@/lib/types';

interface SandboxPreviewProps {
  projectId: string;
  snapshotId: string | null;
  files: ProjectFile[];
  isStreaming: boolean;
  isBuildingSandbox: boolean;
  sandboxMeta?: SandboxBuildMeta | null;
  buildError?: SandboxErrorContext | null;
  inspectMode: boolean;
  onToggleInspectMode: (enabled: boolean) => void;
  selectedElement: SelectedElementContext | null;
  onSelectElement: (el: SelectedElementContext | null) => void;
  onInstantSaveFiles: (updatedFiles: ProjectFile[], summary: string) => Promise<void>;
  onRequestAiEditForElement: () => void;
  onRequestAutoFix: (error: SandboxErrorContext) => void;
  onStorageMutated: () => void;
  onOpenTerminal: () => void;
  onErrorStateChange?: (hasError: boolean) => void;
  externalReloadSignal?: number;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export function SandboxPreview({
  projectId,
  snapshotId,
  files,
  isStreaming,
  isBuildingSandbox,
  sandboxMeta,
  buildError,
  inspectMode,
  onToggleInspectMode,
  selectedElement,
  onSelectElement,
  onInstantSaveFiles,
  onRequestAiEditForElement,
  onRequestAutoFix,
  onStorageMutated,
  onOpenTerminal,
  onErrorStateChange,
  externalReloadSignal = 0,
}: SandboxPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeError, setRuntimeError] = useState<SandboxErrorContext | null>(null);
  const [dismissedErrorKey, setDismissedErrorKey] = useState<string>('');
  const [instantText, setInstantText] = useState('');
  const [instantFeedback, setInstantFeedback] = useState<{
    type: 'ok' | 'info';
    text: string;
  } | null>(null);
  const [savingInstant, setSavingInstant] = useState(false);

  // Reset runtime error whenever snapshot or backend build completes
  useEffect(() => {
    setRuntimeError(null);
    setDismissedErrorKey('');
  }, [snapshotId, sandboxMeta?.builtAt, reloadNonce]);

  // Sync inspectMode into iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage({ __atoms: true, type: 'SET_INSPECT_MODE', enabled: inspectMode }, '*');
    }
  }, [inspectMode, snapshotId, reloadNonce]);

  useEffect(() => {
    setInstantText(selectedElement?.textContent || '');
    setInstantFeedback(null);
  }, [selectedElement]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || !data.__atoms) return;

      if (data.type === 'SANDBOX_READY') {
        const win = iframeRef.current?.contentWindow;
        if (win) {
          win.postMessage({ __atoms: true, type: 'SET_INSPECT_MODE', enabled: inspectMode }, '*');
        }
      } else if (data.type === 'ELEMENT_SELECTED' && data.element) {
        onSelectElement(data.element as SelectedElementContext);
      } else if (data.type === 'SANDBOX_ERROR' && data.error) {
        setRuntimeError(data.error as SandboxErrorContext);
      } else if (data.type === 'DB_MUTATED' || data.type === 'STORAGE_MUTATED') {
        onStorageMutated();
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [inspectMode, onSelectElement, onStorageMutated]);

  const activeError: SandboxErrorContext | null = buildError || runtimeError;
  const activeErrorKey = activeError
    ? `${activeError.phase}:${activeError.file || ''}:${activeError.message}`
    : '';
  const showErrorBar = Boolean(
    activeError && activeErrorKey !== dismissedErrorKey && !isStreaming && !isBuildingSandbox
  );

  useEffect(() => {
    onErrorStateChange?.(showErrorBar);
  }, [showErrorBar, onErrorStateChange]);

  const handleInstantTextApply = async () => {
    if (!selectedElement || !instantText.trim()) return;
    const result = applyInstantTextPatch(files, selectedElement, instantText.trim());
    if (!result.applied || !result.updatedFiles) {
      setInstantFeedback({
        type: 'info',
        text: '动态数据文本，请点「AI 精修」修改',
      });
      return;
    }

    iframeRef.current?.contentWindow?.postMessage(
      { __atoms: true, type: 'PREVIEW_TEXT_PATCH', newText: instantText.trim() },
      '*'
    );
    setSavingInstant(true);
    try {
      await onInstantSaveFiles(
        result.updatedFiles,
        `Visual Editor · ${result.changedFile}`
      );
      onSelectElement({ ...selectedElement, textContent: instantText.trim() });
      setInstantFeedback({ type: 'ok', text: `已保存并同步后端构建 (${result.changedFile})` });
    } finally {
      setSavingInstant(false);
    }
  };

  const handleClearSelection = () => {
    onSelectElement(null);
    iframeRef.current?.contentWindow?.postMessage(
      { __atoms: true, type: 'CLEAR_SELECTION' },
      '*'
    );
  };

  const renderUrl = snapshotId
    ? `/api/sandbox/${encodeURIComponent(projectId)}/render?snapshotId=${encodeURIComponent(snapshotId)}&inspect=1&b=${encodeURIComponent(sandboxMeta?.builtAt || '0')}&r=${reloadNonce}-${externalReloadSignal}`
    : null;

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full rounded-[28px] shadow-[0_16px_48px_rgba(0,0,0,0.12)] border border-black/[0.08]'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.09)] border border-black/[0.08]'
        : 'w-full h-full';

  return (
    <div className="h-full flex flex-col bg-[#f5f5f7] relative min-h-0">
      {/* Preview Sub-toolbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-black/[0.06] bg-white/85 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <Tooltip
            content="Visual Editor 点选修改"
            subtext="开启后点击页面任意元素，支持 0ms 即时改文案或发给 Alex 改样式"
            side="bottom"
          >
            <button
              type="button"
              disabled={!renderUrl || isStreaming || isBuildingSandbox}
              onClick={() => onToggleInspectMode(!inspectMode)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all disabled:opacity-40 ${
                inspectMode
                  ? 'bg-[#0071e3] text-white shadow-xs'
                  : 'border border-black/[0.08] bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>点选修改</span>
            </button>
          </Tooltip>

          {/* Backend Sandbox Status Badge */}
          <Tooltip
            content="后端隔离执行沙箱"
            subtext="点击切换 Terminal 查看真实 Firecracker 容器日志或执行 Shell 命令"
            side="bottom"
          >
            <button
              type="button"
              onClick={onOpenTerminal}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono transition ${
                isBuildingSandbox
                  ? 'bg-[#0071e3]/10 border-[#0071e3]/30 text-[#0071e3]'
                  : sandboxMeta?.exitCode === 0
                    ? 'bg-emerald-50 border-emerald-200/80 text-emerald-700 hover:bg-emerald-100/70'
                    : sandboxMeta && sandboxMeta.exitCode !== 0
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-zinc-100 border-black/[0.06] text-zinc-500 hover:bg-zinc-200/70'
              }`}
            >
              {isBuildingSandbox ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Server className="w-3 h-3" />
              )}
              <span>
                {isBuildingSandbox
                  ? '沙箱构建中...'
                  : sandboxMeta?.provider === 'vercel-firecracker'
                    ? `Firecracker · ${sandboxMeta.region}`
                    : sandboxMeta?.provider === 'local-vite'
                      ? 'Backend Sandbox'
                      : 'Sandbox'}
              </span>
            </button>
          </Tooltip>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center p-0.5 rounded-full bg-zinc-200/65">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="桌面端"
              className={`p-1.5 rounded-full transition ${
                viewport === 'desktop' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="平板端"
              className={`p-1.5 rounded-full transition ${
                viewport === 'tablet' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="移动端"
              className={`p-1.5 rounded-full transition ${
                viewport === 'mobile' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="刷新"
            className="p-1.5 rounded-full border border-black/[0.08] bg-white text-zinc-500 hover:text-[#1d1d1f] transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Frosted Visual Editor Quick-Edit Bar */}
      {selectedElement && (
        <div className="px-3.5 py-2.5 border-b border-[#0071e3]/20 bg-[#0071e3]/[0.05] backdrop-blur-md flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded-full bg-[#0071e3] text-white font-mono text-[11px] shrink-0">
            {selectedElement.componentName ? `${selectedElement.componentName} · ` : ''}
            &lt;{selectedElement.tagName.toLowerCase()}&gt;
          </span>

          <input
            type="text"
            value={instantText}
            onChange={(e) => setInstantText(e.target.value)}
            placeholder="编辑文案..."
            className="flex-1 min-w-[140px] px-3 py-1.5 rounded-full border border-black/[0.08] bg-white text-xs text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25"
          />

          <button
            type="button"
            disabled={savingInstant || !instantText.trim() || instantText.trim() === selectedElement.textContent.trim()}
            onClick={handleInstantTextApply}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-black/[0.08] bg-white text-xs font-medium text-[#1d1d1f] hover:bg-zinc-50 transition disabled:opacity-40"
          >
            {savingInstant ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
            即时改文案
          </button>

          <button
            type="button"
            onClick={onRequestAiEditForElement}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0071e3] text-white text-xs font-medium hover:bg-[#0077ed] transition"
          >
            <Sparkles className="w-3 h-3" />
            AI 精修
          </button>

          <button
            type="button"
            onClick={handleClearSelection}
            className="p-1 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-black/[0.05] transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {instantFeedback && (
            <span
              className={`text-[11px] w-full ${
                instantFeedback.type === 'ok' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {instantFeedback.text}
            </span>
          )}
        </div>
      )}

      {/* Main Preview Canvas (Real HTTP URL -> Native Same-Origin localStorage!) */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto">
        {!renderUrl ? (
          <div className="flex flex-col items-center justify-center gap-3 text-zinc-400">
            <div className="w-11 h-11 rounded-2xl bg-white border border-black/[0.06] shadow-xs flex items-center justify-center text-[#0071e3]">
              {isStreaming || isBuildingSandbox ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Sparkles className="w-5 h-5" />
              )}
            </div>
            <span className="text-xs font-medium text-zinc-500">
              {isBuildingSandbox
                ? '后端沙箱正在执行 Vite 构建...'
                : isStreaming
                  ? 'Alex 正在编写代码...'
                  : '等待生成预览'}
            </span>
          </div>
        ) : (
          <div
            className={`h-full transition-all duration-200 bg-white overflow-hidden relative ${
              viewport === 'desktop' ? 'w-full' : 'my-5 h-[calc(100%-40px)]'
            } ${viewportWidthClass}`}
          >
            <iframe
              key={renderUrl}
              ref={iframeRef}
              title="Atoms Sandbox Preview"
              src={renderUrl}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"
              className="w-full h-full border-0 bg-white"
            />

            {(isStreaming || isBuildingSandbox) && (
              <div className="absolute top-3 right-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#1d1d1f]/85 text-white text-xs shadow-lg backdrop-blur-md">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60a5fa]" />
                <span>{isBuildingSandbox ? '后端沙箱构建中' : '更新代码中'}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* QA Error Diagnostic Bar */}
      {showErrorBar && activeError && (
        <div className="border-t border-rose-200 bg-rose-50/95 backdrop-blur-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <div className="min-w-0 flex items-center gap-2 text-xs">
              <span className="font-semibold text-rose-900 shrink-0">
                QA · {activeError.file ? `${activeError.file}${activeError.line ? `:${activeError.line}` : ''}` : activeError.phase}
              </span>
              <span className="font-mono text-[11px] text-rose-700 truncate" title={activeError.message}>
                {activeError.message}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRequestAutoFix(activeError)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 transition"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Alex 修复
            </button>
            <button
              type="button"
              onClick={() => setDismissedErrorKey(activeErrorKey)}
              className="p-1.5 rounded-full text-rose-500 hover:bg-rose-100 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
