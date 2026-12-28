import type { ProjectFile } from '../types';

export const BASE_DEPENDENCIES: Record<string, string> = {
  clsx: '^2.1.1',
  'lucide-react': '^0.487.0',
  react: '^19.1.0',
  'react-dom': '^19.1.0',
  recharts: '^2.15.2',
};

export const BASE_DEV_DEPENDENCIES: Record<string, string> = {
  '@tailwindcss/vite': '^4.1.4',
  '@types/react': '^19.1.0',
  '@types/react-dom': '^19.1.0',
  '@vitejs/plugin-react': '^4.4.1',
  tailwindcss: '^4.1.4',
  typescript: '^5.8.3',
  vite: '^6.3.5',
  'vite-plugin-singlefile': '^2.2.0',
};

export function buildBasePackageJson(appName = 'atoms-app'): string {
  return JSON.stringify(
    {
      name: appName,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        dev: 'vite --host 0.0.0.0 --port 5173',
        build: 'vite build',
      },
      dependencies: BASE_DEPENDENCIES,
      devDependencies: BASE_DEV_DEPENDENCIES,
    },
    null,
    2
  );
}

/**
 * Merges any extra dependencies requested by Alex's package.json with our base template
 * and reports whether an extra `npm install` is needed inside the backend sandbox.
 */
export function prepareSandboxFiles(params: {
  projectId: string;
  projectTitle: string;
  files: ProjectFile[];
}): {
  sandboxFiles: { path: string; content: string }[];
  needsInstall: boolean;
  extraPackages: string[];
} {
  const { projectId, projectTitle, files } = params;
  const userPkgFile = files.find((f) => f.path.replace(/^\/+/, '') === 'package.json');

  let mergedDeps = { ...BASE_DEPENDENCIES };
  const extraPackages: string[] = [];

  if (userPkgFile) {
    try {
      const parsed = JSON.parse(userPkgFile.content) as {
        dependencies?: Record<string, string>;
      };
      if (parsed.dependencies && typeof parsed.dependencies === 'object') {
        for (const [pkg, ver] of Object.entries(parsed.dependencies)) {
          if (!BASE_DEPENDENCIES[pkg] && !BASE_DEV_DEPENDENCIES[pkg]) {
            mergedDeps[pkg] = String(ver || 'latest');
            extraPackages.push(pkg);
          }
        }
      }
    } catch {
      // Ignore malformed user package.json
    }
  }

  const pkgJson = JSON.stringify(
    {
      name: `atoms-${projectId.toLowerCase().replace(/[^a-z0-9-]/g, '')}`,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        dev: 'vite --host 0.0.0.0 --port 5173',
        build: 'vite build',
      },
      dependencies: mergedDeps,
      devDependencies: BASE_DEV_DEPENDENCIES,
    },
    null,
    2
  );

  const viteConfig = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['.vercel.run', 'localhost', '127.0.0.1'],
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
    cssCodeSplit: false,
  },
});
`;

  const indexHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectTitle.replace(/</g, '&lt;')}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;

  const userCssFiles = files.filter((f) => f.path.endsWith('.css'));
  const extraCss = userCssFiles
    .map((f) =>
      f.content
        .replace(/@import\s+["']tailwindcss["']\s*;?/g, '')
        .replace(/@tailwind\s+\w+\s*;?/g, '')
    )
    .join('\n');

  const indexCss = `@import "tailwindcss";

@layer base {
  :root {
    color-scheme: light;
  }

  html, body, #root {
    min-height: 100%;
    margin: 0;
    padding: 0;
  }

  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }

  select:not([multiple]) {
    appearance: none;
    -webkit-appearance: none;
    padding-right: 2.1rem !important;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 0.65rem center;
    background-size: 12px 12px;
  }
}

${extraCss}
`;

  const mainTsx = `import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

class AtomsErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    const report = (window as unknown as { __ATOMS_REPORT_ERROR__?: (e: unknown, p: string) => void }).__ATOMS_REPORT_ERROR__;
    if (report) report(error, 'runtime');
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, fontFamily: 'ui-monospace, monospace', color: '#be123c', background: '#fff1f2', minHeight: '100vh' }}>
          <h3 style={{ fontWeight: 700, marginBottom: 8 }}>Runtime Render Error</h3>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{String(this.state.error.message || this.state.error)}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AtomsErrorBoundary>
      <App />
    </AtomsErrorBoundary>
  </React.StrictMode>
);

if (window.parent && window.parent !== window) {
  window.parent.postMessage({ __atoms: true, type: 'SANDBOX_READY' }, '*');
}
`;

  const sandboxFiles: { path: string; content: string }[] = [
    { path: 'package.json', content: pkgJson },
    { path: 'vite.config.ts', content: viteConfig },
    { path: 'index.html', content: indexHtml },
    { path: 'src/index.css', content: indexCss },
    { path: 'src/main.tsx', content: mainTsx },
  ];

  const reserved = new Set([
    'package.json',
    'vite.config.ts',
    'index.html',
    'src/index.css',
    'src/main.tsx',
  ]);

  for (const f of files) {
    const clean = f.path.replace(/^\/+/, '');
    if (reserved.has(clean)) continue;
    if (clean.endsWith('.css')) continue; // inlined into src/index.css
    sandboxFiles.push({ path: clean, content: f.content });
  }

  return {
    sandboxFiles,
    needsInstall: extraPackages.length > 0,
    extraPackages,
  };
}
