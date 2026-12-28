export interface ProjectFile {
  path: string;
  content: string;
}

export type AgentName = 'User' | 'Mike' | 'Emma' | 'Alex' | 'QA';
export type WorkflowRoute = 'ask' | 'build' | 'edit' | 'visual_edit' | 'fix_error';
export type MessageStatus = 'completed' | 'awaiting_approval' | 'approved' | 'cancelled' | 'error';

export interface PlanFeatureItem {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
}

export interface PlanCollectionItem {
  name: string;
  fields: string[];
  purpose: string;
}

export interface ProductPlan {
  appName: string;
  summary: string;
  designStyle: string;
  storageMode?: 'localStorage' | 'cloudDB' | 'none';
  features: PlanFeatureItem[];
  collections: PlanCollectionItem[];
  plannedFiles: string[];
  userNotes?: string;
}

export interface SelectedElementContext {
  tagName: string;
  componentName?: string;
  textContent: string;
  className: string;
  selector: string;
  outerHtmlSnippet: string;
}

export interface SandboxErrorContext {
  phase: 'compile' | 'runtime';
  file?: string;
  line?: number;
  message: string;
  stack?: string;
}

export interface FileChangeLog {
  path: string;
  action: 'write' | 'delete';
  lines?: number;
}

export interface DbInitLog {
  collection: string;
  count: number;
}

export interface MessageMetadata {
  route?: WorkflowRoute;
  routeReason?: string;
  model?: string;
  durationMs?: number;
  plan?: ProductPlan;
  thought?: string;
  fileChanges?: FileChangeLog[];
  dbInits?: DbInitLog[];
  suggestions?: string[];
  selectedElement?: SelectedElementContext;
  errorContext?: SandboxErrorContext;
}

export interface SandboxBuildMeta {
  provider: 'vercel-firecracker' | 'local-vite' | 'browser-fallback';
  sandboxName: string;
  region: string;
  durationMs: number;
  exitCode: number;
  liveUrl?: string;
  builtAt: string;
}

export interface ProjectDTO {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  slug: string | null;
  publishedSnapshotId: string | null;
  publishedAt: string | null;
  sandboxName: string | null;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
  latestVersion?: number;
}

export interface SnapshotDTO {
  id: string;
  projectId: string;
  version: number;
  summary: string;
  source: string;
  files: ProjectFile[];
  hasCompiledHtml?: boolean;
  buildLogs?: string | null;
  sandboxMeta?: SandboxBuildMeta | null;
  createdAt: string;
}

export interface MessageDTO {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  agentName: AgentName;
  route: WorkflowRoute | null;
  content: string;
  status: MessageStatus;
  metadata: MessageMetadata | null;
  snapshotId: string | null;
  createdAt: string;
}

export interface AppRecordDTO {
  id: string;
  projectId: string;
  collection: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type SSEEvent =
  | { type: 'route'; route: WorkflowRoute; reason: string; agents: AgentName[] }
  | { type: 'agent_start'; agent: AgentName; model: string; messageId?: string }
  | { type: 'ask_delta'; text: string }
  | { type: 'plan_delta'; text: string }
  | { type: 'plan_ready'; messageId: string; plan: ProductPlan; requiresApproval: boolean }
  | { type: 'thought_delta'; text: string }
  | { type: 'file_start'; path: string; action: 'write' | 'delete' }
  | { type: 'file_delta'; path: string; chunk: string }
  | { type: 'file_done'; path: string; action: 'write' | 'delete'; lines: number }
  | { type: 'db_init_done'; collection: string; count: number }
  | { type: 'summary_delta'; text: string }
  | {
      type: 'done';
      snapshot?: SnapshotDTO;
      messages: MessageDTO[];
      suggestions?: string[];
      projectTitle?: string;
    }
  | { type: 'error'; message: string };
