'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  Server,
  Terminal as TerminalIcon,
  XCircle,
} from 'lucide-react';
import type { SandboxBuildMeta } from '@/lib/types';

interface TerminalEntry {
  id: string;
  cmd: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

interface SandboxTerminalPanelProps {
  projectId: string;
  isBuilding: boolean;
  liveBuildLogs: string[];
  savedBuildLogs?: string | null;
  sandboxMeta?: SandboxBuildMeta | null;
  onTriggerRebuild: () => void;
}

const QUICK_COMMANDS = [
  { label: 'uname -a', cmd: 'uname -a' },
  { label: 'node -v', cmd: 'node -v && npm -v' },
  { label: 'ls -la', cmd: 'ls -la && ls -la src' },
  { label: 'package.json', cmd: 'cat package.json' },
  { label: 'vite build', cmd: 'npx vite build' },
];

export function SandboxTerminalPanel({
  projectId,
  isBuilding,
  liveBuildLogs,
  savedBuildLogs,
  sandboxMeta,
  onTriggerRebuild,
}: SandboxTerminalPanelProps) {
  const [command, setCommand] = useState('');
  const [runningCmd, setRunningCmd] = useState(false);
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [execError, setExecError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [liveBuildLogs.length, entries.length]);

  const runCommand = async (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    if (!trimmed || runningCmd) return;
    setRunningCmd(true);
    setExecError('');
    try {
      const res = await fetch(`/api/projects/${projectId}/sandbox/exec`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) {
        setExecError(json.error || '命令执行失败');
        return;
      }
      setEntries((prev) => [
        ...prev,
        {
          id: `cmd_${Date.now()}`,
          cmd: trimmed,
          stdout: json.stdout || '',
          stderr: json.stderr || '',
          exitCode: json.exitCode ?? 0,
          durationMs: json.durationMs ?? 0,
        },
      ]);
      setCommand('');
    } catch (err) {
      setExecError(err instanceof Error ? err.message : '网络错误');
    } finally {
      setRunningCmd(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runCommand(command);
  };

  const displayBuildLogs =
    liveBuildLogs.length > 0
      ? liveBuildLogs.join('\n')
      : savedBuildLogs || '';

  return (
    <div className="h-full flex flex-col bg-[#141416] text-zinc-100 min-h-0">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/10 bg-[#1c1c1f]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Server className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {sandboxMeta?.provider === 'vercel-firecracker'
                ? 'Vercel Firecracker MicroVM'
                : 'Backend Execution Sandbox'}
            </span>
          </div>

          {sandboxMeta && (
            <div className="flex items-center gap-1.5 text-[11px] font-mono">
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-300">
                {sandboxMeta.sandboxName}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-zinc-400">
                {sandboxMeta.region}
              </span>
              {sandboxMeta.exitCode === 0 ? (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" />
                  {(sandboxMeta.durationMs / 1000).toFixed(1)}s
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-400">
                  <XCircle className="w-3 h-3" />
                  exit {sandboxMeta.exitCode}
                </span>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={isBuilding}
          onClick={onTriggerRebuild}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition disabled:opacity-40"
        >
          <RefreshCw className={`w-3 h-3 ${isBuilding ? 'animate-spin' : ''}`} />
          {isBuilding ? '后端构建中...' : '重新构建'}
        </button>
      </div>

      {/* Quick Verification Commands */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-white/10 bg-[#18181b] overflow-x-auto no-scrollbar">
        <span className="text-[11px] text-zinc-500 shrink-0 mr-1">快捷命令:</span>
        {QUICK_COMMANDS.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={runningCmd}
            onClick={() => runCommand(q.cmd)}
            className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-mono text-zinc-300 transition shrink-0 disabled:opacity-40"
          >
            $ {q.label}
          </button>
        ))}
      </div>

      {/* Terminal Output */}
      <div className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-4">
        {displayBuildLogs ? (
          <div className="space-y-1">
            <div className="text-[11px] text-zinc-500 uppercase tracking-wider">
              # Latest Backend Sandbox Build Log
            </div>
            <pre className="whitespace-pre-wrap leading-relaxed text-zinc-300 break-words">
              {displayBuildLogs}
            </pre>
          </div>
        ) : (
          <div className="text-zinc-500 text-xs">
            点击上方「重新构建」或下方快捷命令，在隔离的后端沙箱中执行真实构建与 Shell 命令。
          </div>
        )}

        {isBuilding && (
          <div className="flex items-center gap-2 text-sky-400 text-xs">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Firecracker 后端沙箱正在执行 Vite 构建...</span>
          </div>
        )}

        {entries.map((entry) => (
          <div key={entry.id} className="space-y-1 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-emerald-400">
                ubuntu@sandbox:~/app$ <span className="text-white">{entry.cmd}</span>
              </span>
              <span
                className={`text-[10px] ${
                  entry.exitCode === 0 ? 'text-zinc-500' : 'text-rose-400'
                }`}
              >
                exit {entry.exitCode} · {entry.durationMs}ms
              </span>
            </div>
            {entry.stdout && (
              <pre className="whitespace-pre-wrap text-zinc-200 leading-relaxed break-words">
                {entry.stdout}
              </pre>
            )}
            {entry.stderr && (
              <pre className="whitespace-pre-wrap text-rose-400 leading-relaxed break-words">
                {entry.stderr}
              </pre>
            )}
          </div>
        ))}

        {execError && (
          <div className="rounded-lg bg-rose-950/60 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {execError}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Interactive Shell Input */}
      <form
        onSubmit={handleSubmit}
        className="px-3.5 py-2.5 border-t border-white/10 bg-[#1c1c1f] flex items-center gap-2"
      >
        <TerminalIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          disabled={runningCmd}
          placeholder="在隔离后端沙箱内执行命令（如 uname -a, ls -la, npm run build）..."
          className="flex-1 bg-transparent text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!command.trim() || runningCmd}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition disabled:opacity-40 shrink-0"
        >
          {runningCmd ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3 fill-current" />}
          运行
        </button>
      </form>
    </div>
  );
}
