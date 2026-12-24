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
import { Tooltip } from './Tooltip';
import type { AgentName, MessageDTO, WorkflowRoute } from '@/lib/types';

interface AgentPipelineBarProps {
  isStreaming: boolean;
  activeAgent?: AgentName;
  activeRoute?: WorkflowRoute;
  messages: MessageDTO[];
  hasSnapshot: boolean;
  hasActiveError: boolean;
  onQuickAskMike: () => void;
  onFocusEmmaPlan: () => void;
  onOpenAlexCode: () => void;
  onRunQaCheck: () => void;
  onActivateVisualEdit: () => void;
  onTogglePlanApproval: () => void;
}

type NodeState = 'idle' | 'active' | 'done' | 'waiting' | 'alert';

export function AgentPipelineBar({
  isStreaming,
  activeAgent,
  activeRoute,
  messages,
  hasSnapshot,
  hasActiveError,
  onQuickAskMike,
  onFocusEmmaPlan,
  onOpenAlexCode,
  onRunQaCheck,
  onActivateVisualEdit,
  onTogglePlanApproval,
}: AgentPipelineBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [qaFlash, setQaFlash] = useState<string | null>(null);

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

  const handleQaClick = () => {
    onRunQaCheck();
    setQaFlash(hasActiveError ? '发现异常，请点底部 Alex 修复' : '沙箱编译与运行时校验正常 ✓');
    setTimeout(() => setQaFlash(null), 2200);
  };

  const stateStyles: Record<NodeState, string> = {
    idle: 'bg-white/60 text-zinc-500 border-black/[0.06] hover:bg-white hover:text-zinc-800',
    active:
      'bg-[#0071e3]/10 text-[#0071e3] border-[#0071e3]/35 shadow-[0_0_0_2px_rgba(0,113,227,0.10)]',
    done: 'bg-white text-[#1d1d1f] border-black/[0.08] hover:border-[#0071e3]/40',
    waiting: 'bg-amber-50 text-amber-800 border-amber-300/80 hover:bg-amber-100/70',
    alert: 'bg-rose-50 text-rose-600 border-rose-300/80 hover:bg-rose-100/70',
  };

  const dotStyles: Record<NodeState, string> = {
    idle: 'bg-zinc-300',
    active: 'bg-[#0071e3] animate-pulse',
    done: 'bg-emerald-500',
    waiting: 'bg-amber-500 animate-pulse',
    alert: 'bg-rose-500 animate-pulse',
  };

  const nodes = [
    {
      id: 'mike',
      name: 'Mike',
      role: '路由',
      state: getMikeState(),
      icon: <GitBranch className="w-3 h-3 opacity-70" />,
      tip: 'Mike · 协调官（Gemini 3.5 Flash Lite）',
      subtip: '负责区分纯问答/新建/增量迭代。点击快速向 Mike 提问当前代码结构',
      onClick: onQuickAskMike,
    },
    {
      id: 'emma',
      name: 'Emma',
      role: '规划',
      state: getEmmaState(),
      icon: <Layers className="w-3 h-3 opacity-70" />,
      tip: 'Emma · 产品与架构师（Gemini 3.5 Flash Lite）',
      subtip: hasAwaitingPlan
        ? '有待确认的产品蓝图！点击定位查看并审批'
        : hasEmmaDone
          ? '点击定位查看 Emma 的产品与数据表蓝图'
          : '点击开启「审阅规划」，构建前可先勾选编辑功能清单',
      onClick: onFocusEmmaPlan,
    },
    {
      id: 'alex',
      name: 'Alex',
      role: '编码',
      state: getAlexState(),
      icon: <Cpu className="w-3 h-3 opacity-70" />,
      tip: 'Alex · 全栈工程师（Gemini 3.1 Pro）',
      subtip: '流式写入多文件代码与云端种子数据。点击直接查看 Code 源码',
      onClick: onOpenAlexCode,
    },
    {
      id: 'qa',
      name: 'QA',
      role: '校验',
      state: getQaState(),
      icon: <ShieldCheck className="w-3 h-3 opacity-70" />,
      tip: 'QA · 沙箱编译与运行探针',
      subtip: hasActiveError
        ? '检测到错误，点击切换预览并触发修复'
        : '点击立即重新编译并校验当前预览状态',
      onClick: handleQaClick,
    },
  ];

  const routeActions: {
    key: WorkflowRoute;
    label: string;
    desc: string;
    onTrigger: () => void;
  }[] = [
    {
      key: 'ask',
      label: 'ask · 代码问答',
      desc: '向 Mike 提问（不改代码）',
      onTrigger: () => {
        setExpanded(false);
        onQuickAskMike();
      },
    },
    {
      key: 'build',
      label: 'build · 审阅构建',
      desc: '开启 Emma 人工确认门禁',
      onTrigger: () => {
        setExpanded(false);
        onTogglePlanApproval();
      },
    },
    {
      key: 'visual_edit',
      label: 'visual · 点选精修',
      desc: '开启预览区元素点选修改',
      onTrigger: () => {
        setExpanded(false);
        onActivateVisualEdit();
      },
    },
  ];

  return (
    <div className="border-b border-black/[0.06] bg-white/85 backdrop-blur-md px-3 py-2 shrink-0">
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0">
          {nodes.map((node, idx) => (
            <React.Fragment key={node.id}>
              <Tooltip content={node.tip} subtext={node.subtip} side="bottom">
                <button
                  type="button"
                  onClick={node.onClick}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium transition-all duration-150 active:scale-[0.97] shrink-0 ${stateStyles[node.state]}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotStyles[node.state]}`} />
                  <span>{node.name}</span>
                  <span className="text-[10px] opacity-60 hidden sm:inline">{node.role}</span>
                  {node.state === 'done' && (
                    <Check className="w-2.5 h-2.5 text-emerald-600 -ml-0.5" />
                  )}
                </button>
              </Tooltip>
              {idx < nodes.length - 1 && (
                <span className="w-1.5 h-[1px] bg-zinc-200 shrink-0" />
              )}
            </React.Fragment>
          ))}
        </div>

        <Tooltip
          content="SOP 多智能体快捷入口"
          subtext="展开可直接唤起代码答疑、审阅构建或点选精修"
          side="bottom"
        >
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] text-zinc-500 hover:text-[#1d1d1f] hover:bg-black/[0.04] transition shrink-0"
          >
            <Sparkles className="w-3 h-3 text-[#0071e3]" />
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </Tooltip>
      </div>

      {qaFlash && (
        <div
          className={`mt-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium ${
            hasActiveError ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {qaFlash}
        </div>
      )}

      {expanded && (
        <div className="mt-2 pt-2 border-t border-black/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          {routeActions.map((act) => {
            const isCurrent = lastRoute === act.key;
            return (
              <button
                key={act.key}
                type="button"
                onClick={act.onTrigger}
                className={`text-left px-2.5 py-1.5 rounded-xl border transition active:scale-[0.98] ${
                  isCurrent
                    ? 'bg-[#0071e3]/10 border-[#0071e3]/30 text-[#0071e3]'
                    : 'bg-zinc-50/90 border-black/[0.06] text-zinc-700 hover:bg-white hover:border-[#0071e3]/35'
                }`}
              >
                <div className="text-[11px] font-semibold">{act.label}</div>
                <div className="text-[10px] opacity-70 truncate">{act.desc}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
