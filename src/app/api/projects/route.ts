import { NextRequest, NextResponse } from 'next/server';
import { desc, eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { getDb, projects, snapshots, appRecords, messages } from '@/lib/db';
import { getLatestSnapshot, toProjectDTO } from '@/lib/db/helpers';

const createProjectSchema = z.object({
  workspaceId: z.string().min(4).max(80),
  title: z.string().min(1).max(100).optional(),
  description: z.string().max(400).optional(),
  cloneFromId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const workspaceId = req.nextUrl.searchParams.get('workspaceId') || '';
    const db = getDb();

    const versionRows = await db
      .select({
        projectId: snapshots.projectId,
        maxVersion: sql<number>`coalesce(max(${snapshots.version}), 0)::int`,
      })
      .from(snapshots)
      .groupBy(snapshots.projectId);

    const versionMap = new Map(versionRows.map((r) => [r.projectId, Number(r.maxVersion)]));

    const [featuredRows, myRows] = await Promise.all([
      db
        .select()
        .from(projects)
        .where(eq(projects.isFeatured, true))
        .orderBy(desc(projects.updatedAt))
        .limit(6),
      workspaceId
        ? db
            .select()
            .from(projects)
            .where(eq(projects.workspaceId, workspaceId))
            .orderBy(desc(projects.updatedAt))
            .limit(20)
        : Promise.resolve([]),
    ]);

    return NextResponse.json({
      featuredProjects: featuredRows.map((p) => toProjectDTO(p, versionMap.get(p.id) ?? 0)),
      myProjects: myRows.map((p) => toProjectDTO(p, versionMap.get(p.id) ?? 0)),
    });
  } catch (err) {
    console.error('[GET /api/projects]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '加载项目列表失败' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '无效的创建参数' }, { status: 400 });
    }

    const db = getDb();
    const id = `prj_${nanoid(10)}`;
    const { workspaceId, title, description, cloneFromId } = parsed.data;

    if (cloneFromId) {
      const [sourceProj] = await db
        .select()
        .from(projects)
        .where(eq(projects.id, cloneFromId))
        .limit(1);
      if (!sourceProj) {
        return NextResponse.json({ error: '源项目不存在' }, { status: 404 });
      }

      const [created] = await db
        .insert(projects)
        .values({
          id,
          workspaceId,
          title: title || `${sourceProj.title} (副本)`,
          description: sourceProj.description,
          isFeatured: false,
        })
        .returning();

      const sourceSnap = await getLatestSnapshot(cloneFromId);
      if (sourceSnap) {
        await db.insert(snapshots).values({
          id: `snap_${nanoid(10)}`,
          projectId: id,
          version: 1,
          summary: `从精选案例「${sourceProj.title}」克隆初始化`,
          source: 'seed',
          filesJson: sourceSnap.filesJson,
        });
      }

      const sourceRecords = await db
        .select()
        .from(appRecords)
        .where(eq(appRecords.projectId, cloneFromId));
      if (sourceRecords.length > 0) {
        await db.insert(appRecords).values(
          sourceRecords.map((r) => ({
            id: `rec_${nanoid(10)}`,
            projectId: id,
            collection: r.collection,
            dataJson: r.dataJson,
          }))
        );
      }

      await db.insert(messages).values({
        id: `msg_${nanoid(10)}`,
        projectId: id,
        role: 'assistant',
        agentName: 'Mike',
        route: 'build',
        content: `已为你克隆「${sourceProj.title}」及其 Cloud DB 示例数据。你可以直接体验预览、开启 Visual Editor 点选局部修改，或在下方继续输入迭代需求！`,
        status: 'completed',
      });

      return NextResponse.json({ project: toProjectDTO(created, sourceSnap ? 1 : 0) }, { status: 201 });
    }

    const [created] = await db
      .insert(projects)
      .values({
        id,
        workspaceId,
        title: title?.trim() || '未命名应用',
        description: description?.trim() || '',
        isFeatured: false,
      })
      .returning();

    return NextResponse.json({ project: toProjectDTO(created, 0) }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/projects]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '创建项目失败' },
      { status: 500 }
    );
  }
}
