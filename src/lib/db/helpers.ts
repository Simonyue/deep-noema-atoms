import { and, desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { getDb, projects, snapshots, messages, appRecords } from './index';
import type {
  AppRecordDTO,
  MessageDTO,
  MessageStatus,
  ProjectDTO,
  ProjectFile,
  SnapshotDTO,
  AgentName,
  WorkflowRoute,
} from '../types';

export function toProjectDTO(
  row: typeof projects.$inferSelect,
  latestVersion?: number
): ProjectDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    title: row.title,
    description: row.description,
    slug: row.slug,
    publishedSnapshotId: row.publishedSnapshotId,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    sandboxName: row.sandboxName ?? null,
    isFeatured: row.isFeatured,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    latestVersion,
  };
}

export function toSnapshotDTO(row: typeof snapshots.$inferSelect): SnapshotDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    version: row.version,
    summary: row.summary,
    source: row.source,
    files: row.filesJson ?? [],
    hasCompiledHtml: Boolean(row.compiledHtml),
    buildLogs: row.buildLogs ?? null,
    sandboxMeta: row.sandboxMetaJson ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toMessageDTO(row: typeof messages.$inferSelect): MessageDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    role: row.role === 'user' ? 'user' : 'assistant',
    agentName: (row.agentName as AgentName) || 'Alex',
    route: (row.route as WorkflowRoute) || null,
    content: row.content,
    status: (row.status as MessageStatus) || 'completed',
    metadata: row.metadataJson ?? null,
    snapshotId: row.snapshotId ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAppRecordDTO(row: typeof appRecords.$inferSelect): AppRecordDTO {
  return {
    id: row.id,
    projectId: row.projectId,
    collection: row.collection,
    data: row.dataJson ?? {},
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function flattenAppRecord(row: typeof appRecords.$inferSelect): Record<string, unknown> {
  return {
    ...(row.dataJson ?? {}),
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getLatestSnapshot(projectId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.projectId, projectId))
    .orderBy(desc(snapshots.version))
    .limit(1);
  return rows[0] ?? null;
}

export function mergeFiles(
  existing: ProjectFile[],
  ops: { path: string; action: 'write' | 'delete'; content: string }[]
): ProjectFile[] {
  const map = new Map<string, string>();
  for (const f of existing) {
    map.set(f.path.replace(/^\/+/, ''), f.content);
  }
  for (const op of ops) {
    const clean = op.path.replace(/^\/+/, '');
    if (op.action === 'delete') {
      map.delete(clean);
    } else {
      map.set(clean, op.content);
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      if (a === 'src/App.tsx') return -1;
      if (b === 'src/App.tsx') return 1;
      return a.localeCompare(b);
    })
    .map(([path, content]) => ({ path, content }));
}

export async function seedCollectionIfEmpty(
  projectId: string,
  collection: string,
  records: Record<string, unknown>[]
): Promise<number> {
  if (!records.length) return 0;
  const db = getDb();
  const existing = await db
    .select({ id: appRecords.id })
    .from(appRecords)
    .where(and(eq(appRecords.projectId, projectId), eq(appRecords.collection, collection)))
    .limit(1);

  if (existing.length > 0) return 0;

  const now = new Date();
  const toInsert = records.slice(0, 12).map((item) => {
    const cleaned = { ...item };
    delete cleaned.id;
    delete cleaned.createdAt;
    delete cleaned.updatedAt;
    return {
      id: `rec_${nanoid(10)}`,
      projectId,
      collection,
      dataJson: cleaned,
      createdAt: now,
      updatedAt: now,
    };
  });

  await db.insert(appRecords).values(toInsert);
  return toInsert.length;
}
