import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { getDb, appRecords } from '@/lib/db';
import { toAppRecordDTO } from '@/lib/db/helpers';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const db = getDb();
    const rows = await db
      .select()
      .from(appRecords)
      .where(eq(appRecords.projectId, projectId))
      .orderBy(desc(appRecords.createdAt))
      .limit(300);

    const collections: Record<string, ReturnType<typeof toAppRecordDTO>[]> = {};
    for (const row of rows) {
      if (!collections[row.collection]) collections[row.collection] = [];
      collections[row.collection].push(toAppRecordDTO(row));
    }

    return NextResponse.json({
      collections,
      totalRecords: rows.length,
    });
  } catch (err) {
    console.error('[GET /api/apps/[projectId]/data]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '加载 Cloud DB 数据失败' },
      { status: 500 }
    );
  }
}
