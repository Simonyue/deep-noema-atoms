import type { AgentName } from '../types';
import type { SupportedModel } from '../llm/provider';
import type { PermissionAction } from '../auth/context';

export interface AgentDefinition {
  id: Lowercase<AgentName>;
  name: AgentName;
  title: string;
  description: string;
  defaultModel: SupportedModel;
  badgeColor: string;
}

/**
 * Declarative workflow step contract for extending the SOP pipeline with
 * additional roles (e.g., Bob/Architect, Sarah/SEO), parallel Race Mode nodes,
 * or multi-stage approval gates bound to RBAC permissions.
 */
export interface WorkflowStepSpec {
  stepId: string;
  agent: Exclude<AgentName, 'User'>;
  requiresApproval?: boolean;
  approvalPermission?: PermissionAction;
  parallelGroup?: string;
}

/**
 * Pluggable Multi-Agent Registry.
 * Extend this registry to add specialized Atoms agents (e.g., Bob/Architect,
 * Sarah/SEO Specialist, Security Reviewer, or parallel Race Mode evaluators)
 * without changing the streaming transport or workspace UI shell.
 */
export const AGENT_REGISTRY: Record<Exclude<AgentName, 'User'>, AgentDefinition> = {
  Mike: {
    id: 'mike',
    name: 'Mike',
    title: 'Team Lead & Orchestrator',
    description: '意图路由调度、上下文装配与代码咨询答疑',
    defaultModel: 'gemini-3.5-flash-lite',
    badgeColor: 'zinc',
  },
  Emma: {
    id: 'emma',
    name: 'Emma',
    title: 'Product Manager & Architect',
    description: '拆解需求、制定视觉规范、设计 Cloud DB 数据模型与文件结构',
    defaultModel: 'gemini-3.5-flash-lite',
    badgeColor: 'amber',
  },
  Alex: {
    id: 'alex',
    name: 'Alex',
    title: 'Full-Stack Engineer',
    description: '流式编写与增量修改多文件 React+TS+Tailwind 应用及云端种子数据',
    defaultModel: 'gemini-3.1-pro-preview',
    badgeColor: 'indigo',
  },
  QA: {
    id: 'qa',
    name: 'QA',
    title: 'Sandbox Verifier',
    description: '浏览器端编译校验、运行期异常捕获与最小修复闭环',
    defaultModel: 'gemini-3.1-pro-preview',
    badgeColor: 'rose',
  },
};

export const DEFAULT_BUILD_PIPELINE: WorkflowStepSpec[] = [
  { stepId: 'route', agent: 'Mike' },
  {
    stepId: 'plan',
    agent: 'Emma',
    requiresApproval: false,
    approvalPermission: 'project:approve',
  },
  { stepId: 'implement', agent: 'Alex' },
  { stepId: 'verify', agent: 'QA' },
];
