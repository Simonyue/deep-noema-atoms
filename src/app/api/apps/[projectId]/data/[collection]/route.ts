import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { getDb, appRecords } from '@/lib/db';
import { flattenAppRecord } from '@/lib/db/helpers';

const createRecordSchema = z.object({
  data: z.record(z.unknown()),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; collection: string }> }
) {
  try {
    const { projectId, collection } = await context.params;
    const db = getDb();
    const rows = await db
      .select()
      .from(appRecords)
      .where(and(eq(appRecords.projectId, projectId), eq(appRecords.collection, collection)))
      .orderBy(desc(appRecords.createdAt))
      .limit(200);

    return NextResponse.json({
      records: rows.map(flattenAppRecord),
    });
  } catch (err) {
    console.error('[GET /api/apps/[projectId]/data/[collection]]', err);
    return NextResponse.json({ error: '读取数据集合失败' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ projectId: string; collection: string }> }
) {
  try {
    const { projectId, collection } = await context.params;
    const body = await req.json();
    const parsed = createRecordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '数据格式错误' }, { status: 400 });
    }

    const cleanData = { ...parsed.data.data };
    delete cleanData.id;
    delete cleanData.createdAt;
    delete cleanData.updatedAt;

    const db = getDb();
    const [created] = await db
      .insert(appRecords)
      .values({
        id: `rec_${nanoid(10)}`,
        projectId,
        collection,
        dataJson: cleanData,
      })
      .returning();

    return NextResponse.json({ record: flattenAppRecord(created) }, { status: 201 });
  } catch (err) {
    console.error('[POST /api/apps/[projectId]/data/[collection]]', err);
    return NextResponse.json({ error: '写入数据失败' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string; collection: string }> }
) {
  try {
    const { projectId, collection } = await context.params;
    const db = getDb();
    await db
      .delete(appRecords)
      .where(and(eq(appRecords.projectId, projectId), eq(appRecords.collection, collection)));
    return NextResponse.json({ cleared: true });
  } catch (err) {
    console.error('[DELETE /api/apps/[projectId]/data/[collection]]', err);
    return NextResponse.json({ error: '清空集合失败' }, { status: 500 });
  }
}
