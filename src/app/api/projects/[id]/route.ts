import { NextRequest, NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { getDb, projects, snapshots, messages, appRecords } from '@/lib/db';
import {
  getLatestSnapshot,
  toMessageDTO,
  toProjectDTO,
  toSnapshotDTO,
} from '@/lib/db/helpers';
import { slugify } from '@/lib/utils';

const patchProjectSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  action: z.enum(['publish', 'unpublish', 'rollback', 'cancel_plan']).optional(),
  snapshotId: z.string().optional(),
  slug: z.string().max(48).optional(),
  messageId: z.string().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const [project] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
    if (!project) {
      return NextResponse.json({ error: '项目不存在' }, { status: 404 });
    }

    const [snapRows, msgRows, recRows] = await Promise.all([
      db
        .select()
        .from(snapshots)
        .where(eq(snapshots.projectId, id))
        .orderBy(desc(snapshots.version)),
      db
        .select()
        .from(messages)
        .where(eq(messages.projectId, id))
        .orderBy(asc(messages.createdAt)),
      db
        .select({ collection: appRecords.collection })
        .from(appRecords)
        .where(eq(appRecords.projectId, id)),
    ]);

    const collectionCounts: Record<string, number> = {};
    for (const r of recRows) {
      collectionCounts[r.collection] = (collectionCounts[r.collection] ?? 0) + 1;
    }

    return NextResponse.json({
      project: toProjectDTO(project, snapRows[0]?.version ?? 0),
      snapshots: snapRows.map(toSnapshotDTO),
      messages: msgRows.map(toMessageDTO),
      collectionCounts,
    });
  } catch (err) {
    console.error('[GET /api/projects/[id]]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '加载项目详情失败' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '无效的更新参数' }, { status: 400 });
    }

    const db = getDb();
    const [project] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
    if (!project) {
      return NextResponse.json({ error: '项目不存在' }, { status: 404 });
    }

    const { title, action, snapshotId, slug, messageId } = parsed.data;

    if (action === 'cancel_plan' && messageId) {
      await db
        .update(messages)
        .set({ status: 'cancelled' })
        .where(eq(messages.id, messageId));
      return NextResponse.json({ ok: true });
    }

    if (action === 'publish') {
      const targetSnap = snapshotId
        ? (
            await db
              .select()
              .from(snapshots)
              .where(eq(snapshots.id, snapshotId))
              .limit(1)
          )[0]
        : await getLatestSnapshot(id);

      if (!targetSnap || targetSnap.projectId !== id) {
        return NextResponse.json({ error: '请先生成应用代码后再发布' }, { status: 400 });
      }

      let finalSlug = project.slug;
      if (slug && slug.trim()) {
        const cleaned = slugify(slug);
        if (cleaned.length < 2) {
          return NextResponse.json({ error: '短链至少需要 2 个英文字母或数字' }, { status: 400 });
        }
        const conflict = await db
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.slug, cleaned))
          .limit(1);
        if (conflict.length > 0 && conflict[0].id !== id) {
          return NextResponse.json({ error: `短链 "${cleaned}" 已被占用，请换一个` }, { status: 409 });
        }
        finalSlug = cleaned;
      } else if (!finalSlug) {
        const base = slugify(project.title) || 'app';
        finalSlug = `${base}-${nanoid(4).toLowerCase()}`;
      }

      const [updated] = await db
        .update(projects)
        .set({
          slug: finalSlug,
          publishedSnapshotId: targetSnap.id,
          publishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning();

      return NextResponse.json({ project: toProjectDTO(updated) });
    }

    if (action === 'unpublish') {
      const [updated] = await db
        .update(projects)
        .set({
          publishedSnapshotId: null,
          publishedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, id))
        .returning();

      return NextResponse.json({ project: toProjectDTO(updated) });
    }

    if (action === 'rollback' && snapshotId) {
      const [targetSnap] = await db
        .select()
        .from(snapshots)
        .where(eq(snapshots.id, snapshotId))
        .limit(1);
      if (!targetSnap || targetSnap.projectId !== id) {
        return NextResponse.json({ error: '目标快照不存在' }, { status: 404 });
      }
      const latest = await getLatestSnapshot(id);
      const nextVersion = (latest?.version ?? 0) + 1;

      const [newSnap] = await db
        .insert(snapshots)
        .values({
          id: `snap_${nanoid(10)}`,
          projectId: id,
          version: nextVersion,
          summary: `回滚恢复至 v${targetSnap.version}`,
          source: 'rollback',
          filesJson: targetSnap.filesJson,
        })
        .returning();

      await db
        .update(projects)
        .set({ updatedAt: new Date() })
        .where(eq(projects.id, id));

      return NextResponse.json({ snapshot: toSnapshotDTO(newSnap) });
    }

    if (title) {
      const [updated] = await db
        .update(projects)
        .set({ title: title.trim(), updatedAt: new Date() })
        .where(eq(projects.id, id))
        .returning();
      return NextResponse.json({ project: toProjectDTO(updated) });
    }

    return NextResponse.json({ project: toProjectDTO(project) });
  } catch (err) {
    console.error('[PATCH /api/projects/[id]]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '更新项目失败' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    await db.delete(projects).where(eq(projects.id, id));
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('[DELETE /api/projects/[id]]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '删除项目失败' },
      { status: 500 }
    );
  }
}
