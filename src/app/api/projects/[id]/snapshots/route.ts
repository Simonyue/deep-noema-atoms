import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { getDb, projects, snapshots } from '@/lib/db';
import { getLatestSnapshot, toSnapshotDTO } from '@/lib/db/helpers';

const saveSnapshotSchema = z.object({
  files: z.array(
    z.object({
      path: z.string().min(1),
      content: z.string(),
    })
  ),
  summary: z.string().max(200).optional(),
  source: z.enum(['manual_code', 'visual_instant']).default('manual_code'),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const body = await req.json();
    const parsed = saveSnapshotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '无效的快照参数' }, { status: 400 });
    }

    const db = getDb();
    const latest = await getLatestSnapshot(projectId);
    const nextVersion = (latest?.version ?? 0) + 1;

    const [created] = await db
      .insert(snapshots)
      .values({
        id: `snap_${nanoid(10)}`,
        projectId,
        version: nextVersion,
        summary:
          parsed.data.summary ||
          (parsed.data.source === 'visual_instant'
            ? `Visual Editor 即时改文案 (v${nextVersion})`
            : `手动保存代码修改 (v${nextVersion})`),
        source: parsed.data.source,
        filesJson: parsed.data.files,
      })
      .returning();

    await db
      .update(projects)
      .set({ updatedAt: new Date() })
      .where(eq(projects.id, projectId));

    return NextResponse.json({ snapshot: toSnapshotDTO(created) }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/projects/[id]/snapshots]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '保存快照失败' },
      { status: 500 }
    );
  }
}
