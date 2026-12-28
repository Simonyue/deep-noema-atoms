import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, projects } from '@/lib/db';
import { getLatestSnapshot } from '@/lib/db/helpers';
import { execInBackendSandbox } from '@/lib/sandbox/backend-sandbox';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/utils';

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

const execSchema = z.object({
  command: z.string().min(1).max(500),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const rl = checkRateLimit(`exec:${getClientIp(req.headers)}`, false);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `命令执行过于频繁，请 ${rl.resetInSec} 秒后重试` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '无效的请求体' }, { status: 400 });
  }

  const parsed = execSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: '请输入有效的终端命令' }, { status: 400 });
  }

  const db = getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    return NextResponse.json({ error: '项目不存在' }, { status: 404 });
  }

  const latestSnap = await getLatestSnapshot(projectId);

  try {
    const result = await execInBackendSandbox({
      projectId,
      projectTitle: project.title,
      files: latestSnap?.filesJson ?? [],
      command: parsed.data.command.trim(),
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error('[POST /api/projects/[id]/sandbox/exec]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '沙箱终端执行失败' },
      { status: 500 }
    );
  }
}
