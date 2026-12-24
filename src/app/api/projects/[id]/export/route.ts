import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import JSZip from 'jszip';
import { getDb, projects, snapshots } from '@/lib/db';
import { getLatestSnapshot } from '@/lib/db/helpers';
import { slugify } from '@/lib/utils';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await context.params;
    const snapshotId = req.nextUrl.searchParams.get('snapshotId');
    const db = getDb();

    const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) {
      return NextResponse.json({ error: '项目不存在' }, { status: 404 });
    }

    const snap = snapshotId
      ? (await db.select().from(snapshots).where(eq(snapshots.id, snapshotId)).limit(1))[0]
      : await getLatestSnapshot(projectId);

    if (!snap || snap.projectId !== projectId) {
      return NextResponse.json({ error: '暂无可导出的代码快照' }, { status: 400 });
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      `${req.nextUrl.protocol}//${req.nextUrl.host}`;

    const pkgName = slugify(project.title) || 'atoms-generated-app';
    const zip = new JSZip();

    zip.file(
      'package.json',
      JSON.stringify(
        {
          name: pkgName,
          private: true,
          version: '0.1.0',
          type: 'module',
          scripts: {
            dev: 'vite',
            build: 'vite build',
            preview: 'vite preview',
          },
          dependencies: {
            clsx: '^2.1.1',
            'lucide-react': '^0.487.0',
            react: '^19.1.0',
            'react-dom': '^19.1.0',
            recharts: '^2.15.2',
          },
          devDependencies: {
            '@tailwindcss/vite': '^4.1.4',
            '@types/react': '^19.1.0',
            '@types/react-dom': '^19.1.0',
            '@vitejs/plugin-react': '^4.4.1',
            tailwindcss: '^4.1.4',
            typescript: '^5.8.3',
            vite: '^6.3.5',
          },
        },
        null,
        2
      )
    );

    zip.file(
      'vite.config.ts',
      `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
});
`
    );

    zip.file(
      'tsconfig.json',
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2020',
            lib: ['ES2020', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            moduleResolution: 'bundler',
            jsx: 'react-jsx',
            strict: false,
            noEmit: true,
          },
          include: ['src'],
        },
        null,
        2
      )
    );

    zip.file(
      'vercel.json',
      JSON.stringify(
        {
          rewrites: [{ source: '/(.*)', destination: '/index.html' }],
        },
        null,
        2
      )
    );

    zip.file(
      'index.html',
      `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${project.title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`
    );

    zip.file(
      'src/index.css',
      `@import "tailwindcss";\n`
    );

    zip.file(
      'src/atoms-db.ts',
      `// Portable AtomsDB adapter: uses localStorage by default when run standalone,
// or point VITE_ATOMS_CLOUD_URL to your deployed DeepNoema Atoms Studio instance.
const BASE_URL = (import.meta as any).env?.VITE_ATOMS_CLOUD_URL || '';
const PROJECT_ID = ${JSON.stringify(projectId)};

function localKey(col: string) {
  return \`atomsdb_\${PROJECT_ID}_\${col}\`;
}

function readLocal(col: string): any[] {
  try {
    return JSON.parse(localStorage.getItem(localKey(col)) || '[]');
  } catch {
    return [];
  }
}

function writeLocal(col: string, rows: any[]) {
  localStorage.setItem(localKey(col), JSON.stringify(rows));
}

export function initAtomsDB() {
  (window as any).atomsDB = {
    async list(collection: string) {
      if (BASE_URL) {
        const res = await fetch(\`\${BASE_URL}/api/apps/\${PROJECT_ID}/data/\${encodeURIComponent(collection)}\`);
        const json = await res.json();
        return json.records || [];
      }
      return readLocal(collection);
    },
    async create(collection: string, data: Record<string, unknown>) {
      if (BASE_URL) {
        const res = await fetch(\`\${BASE_URL}/api/apps/\${PROJECT_ID}/data/\${encodeURIComponent(collection)}\`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data }),
        });
        const json = await res.json();
        return json.record;
      }
      const rows = readLocal(collection);
      const now = new Date().toISOString();
      const record = { ...data, id: 'rec_' + Math.random().toString(36).slice(2, 10), createdAt: now, updatedAt: now };
      rows.unshift(record);
      writeLocal(collection, rows);
      return record;
    },
    async update(collection: string, id: string, patch: Record<string, unknown>) {
      if (BASE_URL) {
        const res = await fetch(\`\${BASE_URL}/api/apps/\${PROJECT_ID}/data/\${encodeURIComponent(collection)}/\${id}\`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: patch }),
        });
        const json = await res.json();
        return json.record;
      }
      const rows = readLocal(collection);
      const next = rows.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r));
      writeLocal(collection, next);
      return next.find((r) => r.id === id);
    },
    async remove(collection: string, id: string) {
      if (BASE_URL) {
        await fetch(\`\${BASE_URL}/api/apps/\${PROJECT_ID}/data/\${encodeURIComponent(collection)}/\${id}\`, {
          method: 'DELETE',
        });
        return { deleted: true };
      }
      const rows = readLocal(collection).filter((r) => r.id !== id);
      writeLocal(collection, rows);
      return { deleted: true };
    },
  };
}
`
    );

    zip.file(
      'src/main.tsx',
      `import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { initAtomsDB } from './atoms-db';
import App from './App';

initAtomsDB();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`
    );

    zip.file(
      'README.md',
      `# ${project.title}

Exported from **DeepNoema Atoms Studio** (${appUrl}) · Snapshot v${snap.version}

## Local Development

\`\`\`bash
npm install
npm run dev
\`\`\`

## Deploy to Vercel

Push this repository to GitHub and import it on [Vercel](https://vercel.com).
`
    );

    for (const f of snap.filesJson) {
      const cleanPath = f.path.replace(/^\/+/, '');
      zip.file(cleanPath, f.content);
    }

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${pkgName}-v${snap.version}.zip"`,
      },
    });
  } catch (err) {
    console.error('[GET /api/projects/[id]/export]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '导出项目失败' },
      { status: 500 }
    );
  }
}
