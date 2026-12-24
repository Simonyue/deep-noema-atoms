import type { NextRequest } from 'next/server';

export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer';

export type PermissionAction =
  | 'project:read'
  | 'project:write'
  | 'project:publish'
  | 'project:rollback'
  | 'project:approve'
  | 'db:write';

export interface RequestContext {
  workspaceId: string;
  userId: string | null;
  role: WorkspaceRole;
  isAnonymous: boolean;
}

const ROLE_PERMISSIONS: Record<WorkspaceRole, Set<PermissionAction>> = {
  owner: new Set([
    'project:read',
    'project:write',
    'project:publish',
    'project:rollback',
    'project:approve',
    'db:write',
  ]),
  admin: new Set([
    'project:read',
    'project:write',
    'project:publish',
    'project:rollback',
    'project:approve',
    'db:write',
  ]),
  editor: new Set(['project:read', 'project:write', 'db:write']),
  viewer: new Set(['project:read']),
};

/**
 * Auth & RBAC Extension Seam.
 *
 * Current Demo Mode (Zero-Signup):
 * Resolves an anonymous workspace context from header/query so evaluators can
 * use every capability immediately without registering an account.
 *
 * Production Extension Path:
 * 1. Replace anonymous resolution with server-verified session lookup (e.g., Better Auth / NextAuth).
 * 2. Resolve `role` from `workspace_members(user_id, workspace_id, role)`.
 * 3. Call `assertPermission(ctx, action)` in API handlers and enforce Postgres RLS by `workspace_id`.
 */
export async function resolveRequestContext(
  req: NextRequest,
  fallbackWorkspaceId = 'anonymous'
): Promise<RequestContext> {
  const headerWs = req.headers.get('x-workspace-id')?.trim();
  const queryWs = req.nextUrl.searchParams.get('workspaceId')?.trim();
  const workspaceId = headerWs || queryWs || fallbackWorkspaceId;

  return {
    workspaceId,
    userId: null,
    role: 'owner',
    isAnonymous: true,
  };
}

export function hasPermission(ctx: RequestContext, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[ctx.role]?.has(action) ?? false;
}

export function assertPermission(ctx: RequestContext, action: PermissionAction): void {
  if (!hasPermission(ctx, action)) {
    throw new Error(`权限不足：当前角色 (${ctx.role}) 无权执行 ${action}`);
  }
}
