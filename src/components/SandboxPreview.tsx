'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Loader2,
  Monitor,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tablet,
  Wand2,
  X,
  Check,
} from 'lucide-react';
import { compileProjectToHtml } from '@/lib/sandbox/compiler';
import { applyInstantTextPatch } from '@/lib/sandbox/instant-edit';
import type {
  ProjectFile,
  SandboxErrorContext,
  SelectedElementContext,
} from '@/lib/types';

interface SandboxPreviewProps {
  projectId: string;
  files: ProjectFile[];
  isStreaming: boolean;
  inspectMode: boolean;
  onToggleInspectMode: (enabled: boolean) => void;
  selectedElement: SelectedElementContext | null;
  onSelectElement: (el: SelectedElementContext | null) => void;
  onInstantSaveFiles: (updatedFiles: ProjectFile[], summary: string) => Promise<void>;
  onRequestAiEditForElement: () => void;
  onRequestAutoFix: (error: SandboxErrorContext) => void;
  onDbMutated: () => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export function SandboxPreview({
  projectId,
  files,
  isStreaming,
  inspectMode,
  onToggleInspectMode,
  selectedElement,
  onSelectElement,
  onInstantSaveFiles,
  onRequestAiEditForElement,
  onRequestAutoFix,
  onDbMutated,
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

  // Compile project files in-browser via sucrase (zero external CDN)
  const compiled = useMemo(() => {
    if (files.length === 0) return null;
    return compileProjectToHtml({
      projectId,
      files,
      interactiveInspector: true,
    });
  }, [projectId, files]);

  // Reset runtime error whenever files change
  useEffect(() => {
    setRuntimeError(null);
    setDismissedErrorKey('');
  }, [files, reloadNonce]);

  // Sync inspectMode into iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage({ __atoms: true, type: 'SET_INSPECT_MODE', enabled: inspectMode }, '*');
    }
  }, [inspectMode, compiled, reloadNonce]);

  // Sync selected element text input
  useEffect(() => {
    setInstantText(selectedElement?.textContent || '');
    setInstantFeedback(null);
  }, [selectedElement]);

  // Listen for postMessage events from iframe runtime bridge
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
      } else if (data.type === 'DB_MUTATED') {
        onDbMutated();
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [inspectMode, onSelectElement, onDbMutated]);

  const activeError: SandboxErrorContext | null = compiled?.error || runtimeError;
  const activeErrorKey = activeError
    ? `${activeError.phase}:${activeError.file || ''}:${activeError.message}`
    : '';
  const showErrorBar = Boolean(activeError && activeErrorKey !== dismissedErrorKey && !isStreaming);

  const handleInstantTextApply = async () => {
    if (!selectedElement || !instantText.trim()) return;
    const result = applyInstantTextPatch(files, selectedElement, instantText.trim());
    if (!result.applied || !result.updatedFiles) {
      setInstantFeedback({
        type: 'info',
        text: '该文本来自变量或云端数据，请点右侧「发给 Alex 精修」进行修改。',
      });
      return;
    }

    // Immediate DOM patch for zero-latency feel, then persist immutable snapshot
    iframeRef.current?.contentWindow?.postMessage(
      { __atoms: true, type: 'PREVIEW_TEXT_PATCH', newText: instantText.trim() },
      '*'
    );
    setSavingInstant(true);
    try {
      await onInstantSaveFiles(
        result.updatedFiles,
        `Visual Editor 即时改文案 (${result.changedFile})`
      );
      onSelectElement({ ...selectedElement, textContent: instantText.trim() });
      setInstantFeedback({ type: 'ok', text: `已 0ms 写入 ${result.changedFile} 并保存快照` });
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

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full rounded-2xl shadow-lg border border-zinc-200'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full rounded-xl shadow-md border border-zinc-200'
        : 'w-full h-full';

  return (
    <div className="h-full flex flex-col bg-zinc-100/70 relative min-h-0">
      {/* Preview Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-zinc-200 bg-white">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!compiled || isStreaming}
            onClick={() => onToggleInspectMode(!inspectMode)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition disabled:opacity-40 ${
              inspectMode
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            点选修改 {inspectMode ? '· 开启中' : ''}
          </button>

          {inspectMode && (
            <span className="hidden md:inline text-[11px] text-indigo-600 font-medium">
              点击页面任意元素即可改文案或交给 Alex 精修
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center p-0.5 rounded-lg border border-zinc-200 bg-zinc-50">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="桌面端"
              className={`p-1 rounded-md transition ${
                viewport === 'desktop' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="平板端"
              className={`p-1 rounded-md transition ${
                viewport === 'tablet' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="移动端"
              className={`p-1 rounded-md transition ${
                viewport === 'mobile' ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-400 hover:text-zinc-700'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="刷新预览"
            className="p-1.5 rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Visual Editor Selected Element Quick-Edit Bar */}
      {selectedElement && (
        <div className="px-3.5 py-2.5 border-b border-indigo-200 bg-indigo-50/70 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono text-[11px] shrink-0">
                Visual Editor
              </span>
              <span className="font-mono text-indigo-950 truncate">
                {selectedElement.componentName ? `${selectedElement.componentName} · ` : ''}
                &lt;{selectedElement.tagName.toLowerCase()}&gt;
              </span>
            </div>
            <button
              type="button"
              onClick={handleClearSelection}
              className="p-1 rounded text-indigo-500 hover:bg-indigo-100 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={instantText}
              onChange={(e) => setInstantText(e.target.value)}
              placeholder="修改文案内容..."
              className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
            <button
              type="button"
              disabled={savingInstant || !instantText.trim() || instantText.trim() === selectedElement.textContent.trim()}
              onClick={handleInstantTextApply}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-indigo-800 hover:bg-indigo-50 transition disabled:opacity-45"
            >
              {savingInstant ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
              免 AI 即时改文案 (0ms)
            </button>
            <button
              type="button"
              onClick={onRequestAiEditForElement}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition"
            >
              <Sparkles className="w-3 h-3" />
              发给 Alex 改样式/逻辑
            </button>
          </div>

          {instantFeedback && (
            <div
              className={`text-[11px] ${
                instantFeedback.type === 'ok' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {instantFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Main Preview Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto p-0">
        {!compiled ? (
          <div className="flex flex-col items-center justify-center p-8 text-center space-y-3 max-w-sm">
            <div className="w-12 h-12 rounded-2xl bg-white border border-zinc-200 shadow-xs flex items-center justify-center text-indigo-600">
              {isStreaming ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Sparkles className="w-6 h-6" />
              )}
            </div>
            <div className="text-sm font-semibold text-zinc-900">
              {isStreaming ? '智能体团队正在构建你的应用...' : '在左侧描述你的想法'}
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed">
              {isStreaming
                ? 'Alex 正在流式编写多文件 React + TypeScript 代码，完成后将在此处零延迟渲染预览。'
                : '支持多文件 React 应用、实时 Cloud DB 数据持久化、Visual Editor 点选修改与一键原子发布。'}
            </p>
          </div>
        ) : (
          <div
            className={`h-full transition-all duration-200 bg-white overflow-hidden relative ${
              viewport === 'desktop' ? 'w-full' : 'my-4 h-[calc(100%-32px)]'
            } ${viewportWidthClass}`}
          >
            <iframe
              key={`${projectId}-${reloadNonce}`}
              ref={iframeRef}
              title="Atoms Sandbox Preview"
              srcDoc={compiled.html}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"
              className="w-full h-full border-0 bg-white"
            />

            {isStreaming && (
              <div className="absolute top-3 right-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-900/90 text-white text-xs shadow-lg backdrop-blur-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                Alex 正在更新代码...
              </div>
            )}
          </div>
        )}
      </div>

      {/* QA Error Diagnostic Bar (Controlled One-Click Auto-Fix) */}
      {showErrorBar && activeError && (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-rose-900">
                QA 沙箱探针捕获{activeError.phase === 'compile' ? '编译' : '运行'}错误
                {activeError.file
                  ? ` · ${activeError.file}${activeError.line ? `:${activeError.line}` : ''}`
                  : ''}
              </div>
              <div className="text-[11px] font-mono text-rose-700 truncate" title={activeError.message}>
                {activeError.message}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRequestAutoFix(activeError)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700 transition shadow-2xs"
            >
              <Wand2 className="w-3.5 h-3.5" />
              一键让 Alex 修复
            </button>
            <button
              type="button"
              onClick={() => setDismissedErrorKey(activeErrorKey)}
              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 transition"
              title="忽略"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
