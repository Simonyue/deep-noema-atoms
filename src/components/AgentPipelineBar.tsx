'use client';

import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AgentName, MessageDTO, WorkflowRoute } from '@/lib/types';

interface AgentPipelineBarProps {
  isStreaming: boolean;
  activeAgent?: AgentName;
  activeRoute?: WorkflowRoute;
  messages: MessageDTO[];
  hasSnapshot: boolean;
  hasActiveError: boolean;
}

type NodeState = 'idle' | 'active' | 'done' | 'waiting' | 'alert';

const ROUTE_CHIPS: { key: WorkflowRoute; label: string; flow: string }[] = [
  { key: 'build', label: 'build', flow: 'Mike → Emma → Alex → QA' },
  { key: 'edit', label: 'edit', flow: 'Mike → Alex (Patch) → QA' },
  { key: 'visual_edit', label: 'visual', flow: '点选 → 0ms/Alex → QA' },
  { key: 'ask', label: 'ask', flow: 'Mike 代码答疑（不改码）' },
  { key: 'fix_error', label: 'fix', flow: 'QA 捕获 → Alex 最小修复' },
];

export function AgentPipelineBar({
  isStreaming,
  activeAgent,
  activeRoute,
  messages,
  hasSnapshot,
  hasActiveError,
}: AgentPipelineBarProps) {
  const [expanded, setExpanded] = useState(false);

  const hasAwaitingPlan = messages.some(
    (m) => m.agentName === 'Emma' && m.status === 'awaiting_approval'
  );
  const hasEmmaDone = messages.some(
    (m) => m.agentName === 'Emma' && (m.status === 'approved' || m.status === 'completed')
  );
  const hasAlexDone = messages.some((m) => m.agentName === 'Alex');
  const lastRoute =
    activeRoute ||
    [...messages]
      .reverse()
      .find((m) => m.route || m.metadata?.route)
      ?.route ||
    undefined;

  const getMikeState = (): NodeState => {
    if (isStreaming && (!activeAgent || activeAgent === 'Mike')) return 'active';
    if (messages.length > 0 || isStreaming) return 'done';
    return 'idle';
  };

  const getEmmaState = (): NodeState => {
    if (isStreaming && activeAgent === 'Emma') return 'active';
    if (hasAwaitingPlan) return 'waiting';
    if (hasEmmaDone) return 'done';
    return 'idle';
  };

  const getAlexState = (): NodeState => {
    if (isStreaming && activeAgent === 'Alex') return 'active';
    if (hasAlexDone || hasSnapshot) return 'done';
    return 'idle';
  };

  const getQaState = (): NodeState => {
    if (hasActiveError) return 'alert';
    if (hasSnapshot && !isStreaming) return 'done';
    return 'idle';
  };

  const nodes: {
    id: string;
    name: string;
    role: string;
    state: NodeState;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'mike',
      name: 'Mike',
      role: '路由',
      state: getMikeState(),
      icon: <GitBranch className="w-3 h-3" />,
    },
    {
      id: 'emma',
      name: 'Emma',
      role: '规划',
      state: getEmmaState(),
      icon: <Layers className="w-3 h-3" />,
    },
    {
      id: 'alex',
      name: 'Alex',
      role: '编码',
      state: getAlexState(),
      icon: <Cpu className="w-3 h-3" />,
    },
    {
      id: 'qa',
      name: 'QA',
      role: '校验',
      state: getQaState(),
      icon: <ShieldCheck className="w-3 h-3" />,
    },
  ];

  const stateStyles: Record<NodeState, string> = {
    idle: 'bg-white/60 text-zinc-400 border-black/[0.06]',
    active:
      'bg-[#0071e3]/10 text-[#0071e3] border-[#0071e3]/35 shadow-[0_0_0_2px_rgba(0,113,227,0.10)]',
    done: 'bg-white text-zinc-800 border-black/[0.08]',
    waiting: 'bg-amber-50 text-amber-700 border-amber-300/80',
    alert: 'bg-rose-50 text-rose-600 border-rose-300/80',
  };

  const dotStyles: Record<NodeState, string> = {
    idle: 'bg-zinc-300',
    active: 'bg-[#0071e3] animate-pulse',
    done: 'bg-emerald-500',
    waiting: 'bg-amber-500 animate-pulse',
    alert: 'bg-rose-500 animate-pulse',
  };

  return (
    <div className="border-b border-black/[0.06] bg-white/80 backdrop-blur-md px-3 py-2 shrink-0">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          {nodes.map((node, idx) => (
            <React.Fragment key={node.id}>
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[11px] font-medium transition-all duration-200 shrink-0 ${stateStyles[node.state]}`}
                title={`${node.name} · ${node.role}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotStyles[node.state]}`} />
                <span>{node.name}</span>
                {node.state === 'done' && (
                  <Check className="w-2.5 h-2.5 text-emerald-600 -ml-0.5" />
                )}
              </div>
              {idx < nodes.length - 1 && (
                <span className="w-2.5 h-[1px] bg-zinc-200 shrink-0" />
              )}
            </React.Fragment>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-zinc-500 hover:text-zinc-900 hover:bg-black/[0.04] transition shrink-0"
          title="查看 5 通道工作流路由"
        >
          <Sparkles className="w-3 h-3 text-[#0071e3]" />
          <span className="hidden sm:inline font-mono">
            {lastRoute ? lastRoute : 'SOP'}
          </span>
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 pt-2 border-t border-black/[0.06] flex flex-wrap gap-1.5">
          {ROUTE_CHIPS.map((chip) => {
            const isActive = lastRoute === chip.key;
            return (
              <div
                key={chip.key}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] border transition ${
                  isActive
                    ? 'bg-[#0071e3]/10 border-[#0071e3]/30 text-[#0071e3] font-medium'
                    : 'bg-zinc-50/90 border-black/[0.06] text-zinc-500'
                }`}
              >
                <span className="font-mono font-semibold">{chip.label}</span>
                <span className="opacity-80">{chip.flow}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
