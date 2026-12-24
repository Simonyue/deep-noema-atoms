'use client';

import React, { useState, useEffect } from 'react';
import { FileCode2, Save, Check, Loader2, Copy } from 'lucide-react';
import type { ProjectFile } from '@/lib/types';

interface CodeWorkbenchProps {
  files: ProjectFile[];
  streamingFile?: string | null;
  onSaveFiles: (updatedFiles: ProjectFile[]) => Promise<void>;
}

export function CodeWorkbench({ files, streamingFile, onSaveFiles }: CodeWorkbenchProps) {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path || '');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (streamingFile && files.some((f) => f.path === streamingFile)) {
      setSelectedPath(streamingFile);
    } else if (!files.some((f) => f.path === selectedPath) && files.length > 0) {
      setSelectedPath(files[0].path);
    }
  }, [files, streamingFile, selectedPath]);

  // Reset local drafts whenever files snapshot changes from outside
  useEffect(() => {
    setDrafts({});
  }, [files]);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];
  const currentContent = activeFile
    ? drafts[activeFile.path] !== undefined
      ? drafts[activeFile.path]
      : activeFile.content
    : '';

  const hasUnsaved = Object.keys(drafts).some((p) => {
    const orig = files.find((f) => f.path === p);
    return orig && orig.content !== drafts[p];
  });

  const handleSave = async () => {
    if (!hasUnsaved) return;
    setSaving(true);
    try {
      const merged = files.map((f) =>
        drafts[f.path] !== undefined ? { ...f, content: drafts[f.path] } : f
      );
      await onSaveFiles(merged);
      setDrafts({});
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!currentContent) return;
    await navigator.clipboard.writeText(currentContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (files.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-zinc-400">
        尚未生成代码文件
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col sm:flex-row min-h-0 bg-white">
      {/* File Tree */}
      <div className="sm:w-52 border-b sm:border-b-0 sm:border-r border-zinc-200 bg-zinc-50/80 p-2.5 overflow-y-auto shrink-0">
        <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Files ({files.length})
        </div>
        <div className="space-y-0.5">
          {files.map((file) => {
            const isSelected = activeFile?.path === file.path;
            const isDirty = drafts[file.path] !== undefined && drafts[file.path] !== file.content;
            const isStreaming = streamingFile === file.path;
            return (
              <button
                key={file.path}
                onClick={() => setSelectedPath(file.path)}
                className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-left text-xs font-mono transition ${
                  isSelected
                    ? 'bg-zinc-900 text-white font-medium'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{file.path}</span>
                </span>
                {isStreaming ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse shrink-0" />
                ) : isDirty ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Editor Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-zinc-200 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-mono font-medium text-zinc-800 truncate">
              {activeFile?.path}
            </span>
            <span className="text-[11px] text-zinc-400 font-mono">
              {currentContent.split('\n').length} lines
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 text-xs text-zinc-600 hover:bg-zinc-50 transition"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              {copied ? '已复制' : '复制'}
            </button>
            <button
              onClick={handleSave}
              disabled={!hasUnsaved || saving}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition disabled:opacity-40"
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : savedToast ? (
                <Check className="w-3 h-3" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              {savedToast ? '已保存并热更新' : '保存并热预览'}
            </button>
          </div>
        </div>

        <textarea
          value={currentContent}
          onChange={(e) => {
            if (!activeFile) return;
            setDrafts((prev) => ({ ...prev, [activeFile.path]: e.target.value }));
          }}
          spellCheck={false}
          className="flex-1 w-full p-4 font-mono text-xs leading-relaxed text-zinc-800 bg-zinc-50/40 resize-none focus:outline-none focus:bg-white"
        />
      </div>
    </div>
  );
}
