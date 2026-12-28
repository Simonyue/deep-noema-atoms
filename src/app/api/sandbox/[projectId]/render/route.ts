import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb, projects, snapshots } from '@/lib/db';
import { getLatestSnapshot } from '@/lib/db/helpers';
import { compileProjectToHtml } from '@/lib/sandbox/compiler';
import { buildRuntimeBridgeScript } from '@/lib/sandbox/runtime-bridge';

export const dynamic = 'force-dynamic';

/**
 * Serves the backend-sandbox-built HTML application on our own stable origin
 * so browser `window.localStorage` / `IndexedDB` persist cleanly across page refreshes
 * and are directly inspectable in browser DevTools, while injecting our Visual Editor
 * & QA runtime bridge script.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const snapshotId = req.nextUrl.searchParams.get('snapshotId') || undefined;
  const inspect = req.nextUrl.searchParams.get('inspect') !== '0';

  const db = getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    return new NextResponse('Project not found', { status: 404 });
  }

  const snap = snapshotId
    ? (await db.select().from(snapshots).where(eq(snapshots.id, snapshotId)).limit(1))[0]
    : await getLatestSnapshot(projectId);

  if (!snap || snap.projectId !== projectId) {
    return new NextResponse('No snapshot built yet', { status: 404 });
  }

  let html: string;

  if (snap.compiledHtml) {
    // Serve real Firecracker/Vite backend-built bundle with runtime bridge injected
    const bridgeScript = `<script>${buildRuntimeBridgeScript(projectId, inspect)}</script>`;
    if (snap.compiledHtml.includes('</head>')) {
      html = snap.compiledHtml.replace('</head>', `${bridgeScript}\n</head>`);
    } else {
      html = `${bridgeScript}\n${snap.compiledHtml}`;
    }
  } else {
    // Graceful fallback for pre-v2 snapshots before their first backend build
    const fallback = compileProjectToHtml({
      projectId,
      files: snap.filesJson,
      interactiveInspector: inspect,
    });
    html = fallback.html;
  }

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
