import Link from 'next/link';
import { eq, or } from 'drizzle-orm';
import { getDb, projects, snapshots } from '@/lib/db';
import { StandaloneAppClient } from '@/components/StandaloneAppClient';

export const dynamic = 'force-dynamic';

export default async function SharedAppPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const db = getDb();

  const [project] = await db
    .select()
    .from(projects)
    .where(or(eq(projects.slug, slug), eq(projects.id, slug)))
    .limit(1);

  if (!project || !project.publishedSnapshotId) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-zinc-50 p-6 text-center space-y-3">
        <div className="text-base font-semibold text-zinc-900">该应用尚未发布或链接已失效</div>
        <p className="text-xs text-zinc-500">
          请返回 DeepNoema Atoms Studio 工作台点击「发布上线」后获取最新访问地址。
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition"
        >
          回到 DeepNoema Atoms Studio
        </Link>
      </div>
    );
  }

  const [snap] = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.id, project.publishedSnapshotId))
    .limit(1);

  if (!snap) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-zinc-50 p-6 text-center space-y-3">
        <div className="text-base font-semibold text-zinc-900">已发布版本快照不存在</div>
        <Link
          href={`/project/${project.id}`}
          className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-xs font-medium"
        >
          返回工作台重新发布
        </Link>
      </div>
    );
  }

  return (
    <StandaloneAppClient
      projectId={project.id}
      projectTitle={project.title}
      version={snap.version}
      files={snap.filesJson}
    />
  );
}
