import { WorkspaceClient } from '@/components/WorkspaceClient';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkspaceClient projectId={id} />;
}
