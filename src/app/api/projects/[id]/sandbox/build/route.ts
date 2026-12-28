import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, projects, snapshots } from '@/lib/db';
import { getLatestSnapshot, toSnapshotDTO } from '@/lib/db/helpers';
import { buildProjectInBackendSandbox } from '@/lib/sandbox/backend-sandbox';

export const maxDuration = 240;
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  let snapshotId: string | undefined;
  try {
    const body = await req.json().catch(() => ({}));
    if (body && typeof body.snapshotId === 'string') {
      snapshotId = body.snapshotId;
    }
  } catch {
    // empty body ok
  }

  const db = getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  const snap = snapshotId
    ? (await db.select().from(snapshots).where(eq(snapshots.id, snapshotId)).limit(1))[0]
    : await getLatestSnapshot(projectId);

  if (!snap || snap.projectId !== projectId) {
    return NextResponse.json({ error: '暂无可构建的代码快照' }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // stream closed
        }
      };

      try {
        emit({ type: 'sandbox_status', status: 'building', snapshotId: snap.id });

        const result = await buildProjectInBackendSandbox({
          projectId,
          projectTitle: project.title,
          files: snap.filesJson,
          onLog: (line) => emit({ type: 'sandbox_log', line }),
        });

        const [updatedSnap] = await db
          .update(snapshots)
          .set({
            compiledHtml: result.ok ? result.compiledHtml ?? null : snap.compiledHtml,
            buildLogs: result.logs,
            sandboxMetaJson: result.meta,
          })
          .where(eq(snapshots.id, snap.id))
          .returning();

        await db
          .update(projects)
          .set({ sandboxName: result.meta.sandboxName, updatedAt: new Date() })
          .where(eq(projects.id, projectId));

        if (result.ok) {
          emit({
            type: 'sandbox_built',
            snapshot: toSnapshotDTO(updatedSnap),
            meta: result.meta,
            logs: result.logs,
          });
        } else {
          emit({
            type: 'sandbox_error',
            snapshot: toSnapshotDTO(updatedSnap),
            meta: result.meta,
            logs: result.logs,
            error: {
              phase: 'compile',
              message: result.errorMessage || '后端沙箱构建失败',
              stack: result.logs.slice(-1500),
            },
          });
        }
      } catch (err) {
        emit({
          type: 'sandbox_error',
          error: {
            phase: 'compile',
            message: err instanceof Error ? err.message : '后端沙箱执行异常',
          },
        });
      } finally {
        try {
          controller.close();
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
