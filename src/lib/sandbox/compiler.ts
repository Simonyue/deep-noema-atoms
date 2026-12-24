import { transform } from 'sucrase';
import type { ProjectFile, SandboxErrorContext } from '../types';
import { buildRuntimeBridgeScript } from './runtime-bridge';

export interface CompileResult {
  ok: boolean;
  html: string;
  error?: SandboxErrorContext;
}

function normalizePath(p: string): string {
  return p.replace(/^\/+/, '').replace(/^\.\//, '');
}

/**
 * Compiles a multi-file React + TypeScript + Tailwind project entirely in-browser
 * using sucrase and self-hosted local runtime bundles (/sandbox/vendor.js +
 * /sandbox/tailwindcss-browser.js) — ZERO external CDN dependencies.
 */
export function compileProjectToHtml(params: {
  projectId: string;
  files: ProjectFile[];
  interactiveInspector?: boolean;
}): CompileResult {
  const { projectId, files, interactiveInspector = true } = params;

  const compiledModules: Record<string, string> = {};
  const cssParts: string[] = [];

  for (const file of files) {
    const cleanPath = normalizePath(file.path);

    if (cleanPath.endsWith('.css')) {
      cssParts.push(file.content);
      continue;
    }

    if (cleanPath.endsWith('.json')) {
      compiledModules[cleanPath] = `module.exports = ${file.content};`;
      continue;
    }

    if (!/\.(tsx?|jsx?)$/.test(cleanPath)) {
      continue;
    }

    try {
      const result = transform(file.content, {
        transforms: ['typescript', 'jsx', 'imports'],
        jsxRuntime: 'classic',
        production: true,
        filePath: cleanPath,
      });
      compiledModules[cleanPath] = result.code;
    } catch (err: unknown) {
      const e = err as { message?: string; loc?: { line?: number } };
      const compileError: SandboxErrorContext = {
        phase: 'compile',
        file: cleanPath,
        line: e.loc?.line,
        message: e.message || 'TypeScript/JSX 编译失败',
      };
      return {
        ok: false,
        html: buildCompileErrorHtml(compileError),
        error: compileError,
      };
    }
  }

  const entryPath =
    Object.keys(compiledModules).find((p) => p === 'src/App.tsx') ||
    Object.keys(compiledModules).find((p) => p === 'src/App.jsx') ||
    Object.keys(compiledModules).find((p) => p.endsWith('App.tsx')) ||
    Object.keys(compiledModules)[0];

  if (!entryPath) {
    const missingErr: SandboxErrorContext = {
      phase: 'compile',
      message: '未找到入口文件 src/App.tsx',
    };
    return {
      ok: false,
      html: buildCompileErrorHtml(missingErr),
      error: missingErr,
    };
  }

  const bridgeScript = buildRuntimeBridgeScript(projectId, interactiveInspector);
  const safeModulesJson = JSON.stringify(compiledModules).replace(/<\/script>/gi, '<\\/script>');
  const safeCss = cssParts.join('\n').replace(/<\/style>/gi, '<\\/style>');

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="/sandbox/tailwindcss-browser.js"></script>
  <script src="/sandbox/vendor.js"></script>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    html, body, #root { min-height: 100%; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    select:not([multiple]) {
      appearance: none;
      -webkit-appearance: none;
      padding-right: 2.1rem !important;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 0.65rem center;
      background-size: 12px 12px;
    }
    ${safeCss}
  </style>
</head>
<body>
  <div id="root"></div>
  <script>${bridgeScript}</script>
  <script>
  (function() {
    var MODULES = ${safeModulesJson};
    var ENTRY = ${JSON.stringify(entryPath)};
    var CACHE = {};

    function resolveModulePath(fromPath, request) {
      if (request.startsWith('@/')) {
        request = 'src/' + request.slice(2);
      } else if (request.startsWith('./') || request.startsWith('../')) {
        var baseParts = fromPath.split('/').slice(0, -1);
        var reqParts = request.split('/');
        for (var i = 0; i < reqParts.length; i++) {
          var part = reqParts[i];
          if (!part || part === '.') continue;
          if (part === '..') baseParts.pop();
          else baseParts.push(part);
        }
        request = baseParts.join('/');
      }
      var candidates = [
        request,
        request + '.tsx',
        request + '.ts',
        request + '.jsx',
        request + '.js',
        request + '.json',
        request + '/index.tsx',
        request + '/index.ts',
        request + '/index.jsx',
        request + '/index.js'
      ];
      for (var c = 0; c < candidates.length; c++) {
        if (Object.prototype.hasOwnProperty.call(MODULES, candidates[c])) {
          return candidates[c];
        }
      }
      return null;
    }

    function createRequire(fromPath) {
      return function localRequire(request) {
        if (request.endsWith('.css')) return {};
        var vendor = window.__SANDBOX_MODULES__ || {};
        if (Object.prototype.hasOwnProperty.call(vendor, request)) {
          return vendor[request];
        }
        var resolved = resolveModulePath(fromPath, request);
        if (!resolved) {
          throw new Error('Cannot find module "' + request + '" imported from "' + fromPath + '"');
        }
        return execModule(resolved);
      };
    }

    function execModule(filePath) {
      if (CACHE[filePath]) return CACHE[filePath].exports;
      var mod = { exports: {} };
      CACHE[filePath] = mod;
      var React = (window.__SANDBOX_MODULES__ && window.__SANDBOX_MODULES__.react) || null;
      var fn = new Function('require', 'module', 'exports', 'React', MODULES[filePath] + '\\n//# sourceURL=' + filePath);
      fn(createRequire(filePath), mod, mod.exports, React);
      return mod.exports;
    }

    try {
      var React = window.__SANDBOX_MODULES__.react;
      var ReactDOMClient = window.__SANDBOX_MODULES__['react-dom/client'];

      function AtomsErrorBoundary(props) {
        React.Component.call(this, props);
        this.state = { error: null };
      }
      AtomsErrorBoundary.prototype = Object.create(React.Component.prototype);
      AtomsErrorBoundary.prototype.constructor = AtomsErrorBoundary;
      AtomsErrorBoundary.getDerivedStateFromError = function(error) {
        return { error: error };
      };
      AtomsErrorBoundary.prototype.componentDidCatch = function(error) {
        if (window.__ATOMS_REPORT_ERROR__) {
          window.__ATOMS_REPORT_ERROR__(error, 'runtime');
        }
      };
      AtomsErrorBoundary.prototype.render = function() {
        if (this.state.error) {
          return React.createElement(
            'div',
            { style: { padding: '24px', fontFamily: 'ui-monospace, monospace', color: '#be123c', background: '#fff1f2', minHeight: '100vh' } },
            React.createElement('h3', { style: { fontWeight: 700, marginBottom: '8px' } }, 'Runtime Render Error'),
            React.createElement('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px' } }, String(this.state.error.message || this.state.error))
          );
        }
        return this.props.children;
      };

      var entryMod = execModule(ENTRY);
      var AppComp = entryMod.default || entryMod.App;
      if (!AppComp) {
        throw new Error('入口文件 ' + ENTRY + ' 未导出默认组件 (export default function App)');
      }

      var rootEl = document.getElementById('root');
      var root = ReactDOMClient.createRoot(rootEl);
      root.render(
        React.createElement(AtomsErrorBoundary, null, React.createElement(AppComp))
      );
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __atoms: true, type: 'SANDBOX_READY' }, '*');
      }
    } catch (err) {
      if (window.__ATOMS_REPORT_ERROR__) {
        window.__ATOMS_REPORT_ERROR__(err, 'runtime');
      }
      var rootEl = document.getElementById('root');
      if (rootEl) {
        rootEl.innerHTML = '<div style="padding:24px;font-family:ui-monospace,monospace;color:#be123c;background:#fff1f2;min-height:100vh;"><strong>Runtime Error</strong><pre style="white-space:pre-wrap;font-size:12px;margin-top:8px;">' +
          String(err && err.message ? err.message : err).replace(/</g, '&lt;') + '</pre></div>';
      }
    }
  })();
  </script>
</body>
</html>`;

  return { ok: true, html };
}

function buildCompileErrorHtml(error: SandboxErrorContext): string {
  const escapedMsg = error.message.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const loc = error.file ? `${error.file}${error.line ? `:${error.line}` : ''}` : 'Sandbox Compiler';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:28px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#fafafa;color:#18181b;">
  <div style="max-width:640px;margin:24px auto;border:1px solid #fecdd3;background:#fff1f2;border-radius:12px;padding:20px;">
    <div style="font-size:13px;font-weight:700;color:#be123c;margin-bottom:6px;">编译检查未通过 · ${loc}</div>
    <pre style="margin:0;white-space:pre-wrap;font-family:ui-monospace,monospace;font-size:12px;color:#881337;line-height:1.6;">${escapedMsg}</pre>
    <div style="margin-top:12px;font-size:12px;color:#71717a;">请点击预览区底部的「一键让 Alex 修复」按钮自动修复该问题。</div>
  </div>
</body>
</html>`;
}
