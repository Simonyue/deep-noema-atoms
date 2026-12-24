import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, appRecords } from '@/lib/db';
import { flattenAppRecord } from '@/lib/db/helpers';

const patchRecordSchema = z.object({
  data: z.record(z.unknown()),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; collection: string; recordId: string }> }
) {
  try {
    const { projectId, collection, recordId } = await context.params;
    const body = await req.json();
    const parsed = patchRecordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '更新数据格式错误' }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(appRecords)
      .where(
        and(
          eq(appRecords.id, recordId),
          eq(appRecords.projectId, projectId),
          eq(appRecords.collection, collection)
        )
      )
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 });
    }

    const patch = { ...parsed.data.data };
    delete patch.id;
    delete patch.createdAt;
    delete patch.updatedAt;

    const [updated] = await db
      .update(appRecords)
      .set({
        dataJson: { ...(existing.dataJson ?? {}), ...patch },
        updatedAt: new Date(),
      })
      .where(eq(appRecords.id, recordId))
      .returning();

    return NextResponse.json({ record: flattenAppRecord(updated) });
  } catch (err) {
    console.error('[PATCH /api/apps/[projectId]/data/[collection]/[recordId]]', err);
    return NextResponse.json({ error: '更新记录失败' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; collection: string; recordId: string }> }
) {
  try {
    const { projectId, collection, recordId } = await context.params;
    const db = getDb();
    await db
      .delete(appRecords)
      .where(
        and(
          eq(appRecords.id, recordId),
          eq(appRecords.projectId, projectId),
          eq(appRecords.collection, collection)
        )
      );
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('[DELETE /api/apps/[projectId]/data/[collection]/[recordId]]', err);
    return NextResponse.json({ error: '删除记录失败' }, { status: 500 });
  }
}
