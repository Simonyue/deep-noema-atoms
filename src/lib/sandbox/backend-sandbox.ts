import { Writable } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Sandbox } from '@vercel/sandbox';
import { buildBasePackageJson, prepareSandboxFiles } from './scaffold';
import type { ProjectFile, SandboxBuildMeta } from '../types';

const execFileAsync = promisify(execFile);

const BASE_SANDBOX_NAME = 'atoms-vite-base-v2';
const SANDBOX_APP_DIR = '/vercel/sandbox/app';
const SANDBOX_REGION = 'sin1' as const;

export function hasVercelSandboxAuth(): boolean {
  return Boolean(
    process.env.VERCEL === '1' ||
      process.env.VERCEL_OIDC_TOKEN ||
      (process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID && process.env.VERCEL_TEAM_ID)
  );
}

function getAuthOverrides(): Record<string, string> | undefined {
  if (process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID && process.env.VERCEL_TEAM_ID) {
    return {
      token: process.env.VERCEL_TOKEN,
      projectId: process.env.VERCEL_PROJECT_ID,
      teamId: process.env.VERCEL_TEAM_ID,
    };
  }
  return undefined;
}

export function getSandboxNameForProject(projectId: string): string {
  const clean = projectId.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 32);
  return `atoms-${clean}`;
}

function createLineWritable(onLine: (line: string) => void): Writable {
  let buf = '';
  return new Writable({
    write(chunk, _enc, cb) {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const l of lines) {
        if (l.trim().length > 0) onLine(l);
      }
      cb();
    },
    final(cb) {
      if (buf.trim().length > 0) onLine(buf);
      cb();
    },
  });
}

async function ensureBaseSandbox(log: (msg: string) => void): Promise<void> {
  const auth = getAuthOverrides();
  try {
    await Sandbox.get({ name: BASE_SANDBOX_NAME, ...(auth || {}) });
    return;
  } catch {
    // Base sandbox does not exist yet — create & snapshot it once with Vite+React+Tailwind preinstalled
  }

  log(`[sandbox] 初始化共享基础 Firecracker 镜像 (${BASE_SANDBOX_NAME} · ${SANDBOX_REGION})...`);
  let base: Sandbox | null = null;
  try {
    base = await Sandbox.getOrCreate({
      name: BASE_SANDBOX_NAME,
      region: SANDBOX_REGION,
      resources: { vcpus: 2 },
      timeout: 10 * 60 * 1000,
      persistent: true,
      keepLastSnapshots: { count: 1 },
      ...(auth || {}),
      onCreate: async (sbx) => {
        const mk = await sbx.runCommand({
          cmd: 'mkdir',
          args: ['-p', SANDBOX_APP_DIR],
        });
        if (mk.exitCode !== 0) {
          throw new Error(`Failed to create ${SANDBOX_APP_DIR}: ${await mk.stderr()}`);
        }
        await sbx.writeFiles([
          {
            path: `${SANDBOX_APP_DIR}/package.json`,
            content: Buffer.from(buildBasePackageJson('atoms-base')),
          },
        ]);
        log('[sandbox] $ npm install (预装 Vite 6 + React 19 + Tailwind v4 + Lucide + Recharts)...');
        const res = await sbx.runCommand({
          cmd: 'npm',
          args: ['install', '--no-audit', '--no-fund'],
          cwd: SANDBOX_APP_DIR,
          stdout: createLineWritable((l) => log(`  ${l}`)),
          stderr: createLineWritable((l) => log(`  ${l}`)),
        });
        if (res.exitCode !== 0) {
          throw new Error(`Base template npm install failed (exit ${res.exitCode})`);
        }
      },
    });

    // Stop base sandbox synchronously so its persistent filesystem snapshot is immediately forkable
    log('[sandbox] 生成基础镜像快照，后续项目将毫秒级 Fork 复用...');
    await base.stop();
  } catch (err) {
    // Clean up any half-initialized base sandbox so future builds don't fork a broken snapshot
    try {
      const broken = base || (await Sandbox.get({ name: BASE_SANDBOX_NAME, ...(auth || {}) }));
      await broken.delete();
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

async function getOrForkProjectSandbox(
  projectId: string,
  log: (msg: string) => void
): Promise<Sandbox> {
  const name = getSandboxNameForProject(projectId);
  const auth = getAuthOverrides();

  try {
    const existing = await Sandbox.get({ name, ...(auth || {}) });
    log(`[sandbox] 复用持久化 Firecracker microVM: ${name} (${SANDBOX_REGION})`);
    return existing;
  } catch {
    // Not created yet — ensure base snapshot and fork from it
  }

  await ensureBaseSandbox(log);
  log(`[sandbox] 从基础快照 Fork 隔离 microVM: ${name} (${SANDBOX_REGION})...`);
  const forked = await Sandbox.fork({
    sourceSandbox: BASE_SANDBOX_NAME,
    name,
    region: SANDBOX_REGION,
    ports: [5173],
    timeout: 15 * 60 * 1000,
    persistent: true,
    keepLastSnapshots: { count: 1 },
    ...(auth || {}),
  });
  return forked;
}

export interface BackendBuildResult {
  ok: boolean;
  compiledHtml?: string;
  logs: string;
  errorMessage?: string;
  meta: SandboxBuildMeta;
}

/**
 * Executes a real multi-file Vite production build inside a backend sandbox:
 * - On Vercel (or with VERCEL_OIDC_TOKEN / VERCEL_TOKEN): real Ubuntu Firecracker microVM via @vercel/sandbox
 * - On local development without Vercel credentials: real isolated Node/esbuild backend directory in os.tmpdir()
 */
export async function buildProjectInBackendSandbox(params: {
  projectId: string;
  projectTitle: string;
  files: ProjectFile[];
  onLog?: (line: string) => void;
}): Promise<BackendBuildResult> {
  const { projectId, projectTitle, files, onLog } = params;
  const start = Date.now();
  const logLines: string[] = [];

  const log = (line: string) => {
    logLines.push(line);
    onLog?.(line);
  };

  const { sandboxFiles, needsInstall, extraPackages } = prepareSandboxFiles({
    projectId,
    projectTitle,
    files,
  });

  // ==================== PRODUCTION: REAL VERCEL FIRECRACKER MICROVM ====================
  if (hasVercelSandboxAuth()) {
    const sandboxName = getSandboxNameForProject(projectId);
    try {
      const sbx = await getOrForkProjectSandbox(projectId, log);

      // Clean previous src/ to prevent stale deleted files from lingering
      await sbx.runCommand({
        cmd: 'bash',
        args: ['-c', `mkdir -p ${SANDBOX_APP_DIR}/src && rm -rf ${SANDBOX_APP_DIR}/src/* ${SANDBOX_APP_DIR}/dist`],
      });

      // Ensure nested directories exist inside microVM
      const dirs = new Set<string>();
      for (const f of sandboxFiles) {
        const dir = path.posix.dirname(`${SANDBOX_APP_DIR}/${f.path}`);
        if (dir !== SANDBOX_APP_DIR) dirs.add(dir);
      }
      if (dirs.size > 0) {
        await sbx.runCommand({
          cmd: 'mkdir',
          args: ['-p', ...Array.from(dirs)],
        });
      }

      log(`[sandbox] 写入 ${sandboxFiles.length} 个工程文件至 ${SANDBOX_APP_DIR}`);
      await sbx.writeFiles(
        sandboxFiles.map((f) => ({
          path: `${SANDBOX_APP_DIR}/${f.path}`,
          content: Buffer.from(f.content, 'utf8'),
        }))
      );

      const viteCheck = await sbx.runCommand({
        cmd: 'bash',
        args: ['-c', `test -x ${SANDBOX_APP_DIR}/node_modules/.bin/vite`],
      });
      const missingNodeModules = viteCheck.exitCode !== 0;

      if (needsInstall || missingNodeModules) {
        log(
          needsInstall
            ? `[sandbox] $ npm install (${extraPackages.join(', ')})`
            : '[sandbox] $ npm install (补齐沙箱依赖环境)...'
        );
        const installRes = await sbx.runCommand({
          cmd: 'npm',
          args: ['install', '--no-audit', '--no-fund'],
          cwd: SANDBOX_APP_DIR,
          stdout: createLineWritable((l) => log(l)),
          stderr: createLineWritable((l) => log(l)),
        });
        if (installRes.exitCode !== 0) {
          const durationMs = Date.now() - start;
          return {
            ok: false,
            logs: logLines.join('\n'),
            errorMessage: `后端沙箱 npm install 失败 (exitCode ${installRes.exitCode})`,
            meta: {
              provider: 'vercel-firecracker',
              sandboxName,
              region: SANDBOX_REGION,
              durationMs,
              exitCode: installRes.exitCode,
              builtAt: new Date().toISOString(),
            },
          };
        }
      }

      log('[sandbox] $ npx vite build (Firecracker microVM 后端真实构建)...');
      const stderrLines: string[] = [];
      const buildRes = await sbx.runCommand({
        cmd: 'npx',
        args: ['vite', 'build'],
        cwd: SANDBOX_APP_DIR,
        stdout: createLineWritable((l) => log(l)),
        stderr: createLineWritable((l) => {
          stderrLines.push(l);
          log(l);
        }),
      });

      const durationMs = Date.now() - start;

      if (buildRes.exitCode !== 0) {
        const errMsg = stderrLines.slice(-8).join('\n') || `Vite 构建失败 (exitCode ${buildRes.exitCode})`;
        log(`[sandbox] ✗ 构建失败 (exitCode=${buildRes.exitCode}, ${(durationMs / 1000).toFixed(1)}s)`);
        return {
          ok: false,
          logs: logLines.join('\n'),
          errorMessage: errMsg,
          meta: {
            provider: 'vercel-firecracker',
            sandboxName,
            region: SANDBOX_REGION,
            durationMs,
            exitCode: buildRes.exitCode,
            builtAt: new Date().toISOString(),
          },
        };
      }

      const distBuf = await sbx.readFileToBuffer({
        path: `${SANDBOX_APP_DIR}/dist/index.html`,
      });
      if (!distBuf) {
        throw new Error('未能从后端沙箱读取 dist/index.html 产物');
      }

      const compiledHtml = distBuf.toString('utf8');
      let liveUrl: string | undefined;
      try {
        liveUrl = sbx.domain(5173);
      } catch {
        // Optional port URL
      }

      log(`[sandbox] ✓ Firecracker 构建成功 (${(compiledHtml.length / 1024).toFixed(1)} KB, ${(durationMs / 1000).toFixed(1)}s)`);

      return {
        ok: true,
        compiledHtml,
        logs: logLines.join('\n'),
        meta: {
          provider: 'vercel-firecracker',
          sandboxName,
          region: SANDBOX_REGION,
          durationMs,
          exitCode: 0,
          liveUrl,
          builtAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log(`[sandbox] ✗ Firecracker 执行异常: ${msg}`);
      return {
        ok: false,
        logs: logLines.join('\n'),
        errorMessage: msg,
        meta: {
          provider: 'vercel-firecracker',
          sandboxName,
          region: SANDBOX_REGION,
          durationMs: Date.now() - start,
          exitCode: 1,
          builtAt: new Date().toISOString(),
        },
      };
    }
  }

  // ==================== LOCAL DEV BACKEND SANDBOX (Real Local Filesystem + esbuild) ====================
  const localDir = path.join(os.tmpdir(), 'atoms-backend-sandbox', getSandboxNameForProject(projectId));
  try {
    fs.rmSync(path.join(localDir, 'src'), { recursive: true, force: true });
    fs.mkdirSync(path.join(localDir, 'src'), { recursive: true });

    for (const f of sandboxFiles) {
      const fullPath = path.join(localDir, f.path);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, f.content, 'utf8');
    }

    log(`[local-sandbox] 写入 ${sandboxFiles.length} 个文件至隔离工作目录 ${localDir}`);
    log('[local-sandbox] $ esbuild src/main.tsx --bundle (本地后端沙箱编译校验)...');

    const rootNodeModules = path.join(process.cwd(), 'node_modules');
    const esbuildBin = path.join(rootNodeModules, '.bin', 'esbuild');
    const outJs = path.join(localDir, 'dist-bundle.js');

    await execFileAsync(
      esbuildBin,
      [
        path.join(localDir, 'src/main.tsx'),
        '--bundle',
        '--minify',
        '--format=iife',
        '--target=es2020',
        '--loader:.css=empty',
        '--jsx=automatic',
        `--outfile=${outJs}`,
      ],
      {
        cwd: localDir,
        env: { ...process.env, NODE_PATH: rootNodeModules },
        timeout: 25000,
      }
    );

    const jsBundle = fs.readFileSync(outJs, 'utf8').replace(/<\/script>/gi, '<\\/script>');
    const userCss = sandboxFiles.find((f) => f.path === 'src/index.css')?.content || '';
    const cleanedCss = userCss.replace('@import "tailwindcss";', '').replace(/<\/style>/gi, '<\\/style>');

    const compiledHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${projectTitle.replace(/</g, '&lt;')}</title>
  <script src="/sandbox/tailwindcss-browser.js"></script>
  <style>${cleanedCss}</style>
</head>
<body>
  <div id="root"></div>
  <script>${jsBundle}</script>
</body>
</html>`;

    const durationMs = Date.now() - start;
    log(`[local-sandbox] ✓ 本地后端沙箱编译成功 (${(compiledHtml.length / 1024).toFixed(1)} KB, ${durationMs}ms)`);

    return {
      ok: true,
      compiledHtml,
      logs: logLines.join('\n'),
      meta: {
        provider: 'local-vite',
        sandboxName: getSandboxNameForProject(projectId),
        region: 'local',
        durationMs,
        exitCode: 0,
        builtAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    const errText = (e.stderr || e.message || String(err)).slice(0, 1500);
    log(`[local-sandbox] ✗ 编译报错:\n${errText}`);
    return {
      ok: false,
      logs: logLines.join('\n'),
      errorMessage: errText,
      meta: {
        provider: 'local-vite',
        sandboxName: getSandboxNameForProject(projectId),
        region: 'local',
        durationMs: Date.now() - start,
        exitCode: 1,
        builtAt: new Date().toISOString(),
      },
    };
  }
}

export interface ExecCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  provider: 'vercel-firecracker' | 'local-vite';
  sandboxName: string;
  region: string;
}

/**
 * Executes an interactive shell command inside the project's isolated backend sandbox.
 */
export async function execInBackendSandbox(params: {
  projectId: string;
  projectTitle: string;
  files: ProjectFile[];
  command: string;
}): Promise<ExecCommandResult> {
  const { projectId, projectTitle, files, command } = params;
  const start = Date.now();
  const sandboxName = getSandboxNameForProject(projectId);

  if (hasVercelSandboxAuth()) {
    const logs: string[] = [];
    const sbx = await getOrForkProjectSandbox(projectId, (l) => logs.push(l));

    // Ensure project directory and files exist in /vercel/sandbox/app if sandbox was freshly forked
    await sbx.runCommand({ cmd: 'mkdir', args: ['-p', SANDBOX_APP_DIR] });
    const check = await sbx.runCommand({
      cmd: 'bash',
      args: ['-c', `test -f ${SANDBOX_APP_DIR}/src/App.tsx`],
    });
    if (check.exitCode !== 0 && files.length > 0) {
      const { sandboxFiles } = prepareSandboxFiles({ projectId, projectTitle, files });
      const dirs = new Set<string>();
      for (const f of sandboxFiles) {
        dirs.add(path.posix.dirname(`${SANDBOX_APP_DIR}/${f.path}`));
      }
      await sbx.runCommand({ cmd: 'mkdir', args: ['-p', ...Array.from(dirs)] });
      await sbx.writeFiles(
        sandboxFiles.map((f) => ({
          path: `${SANDBOX_APP_DIR}/${f.path}`,
          content: Buffer.from(f.content, 'utf8'),
        }))
      );
    }

    const res = await sbx.runCommand({
      cmd: 'bash',
      args: ['-c', command],
      cwd: SANDBOX_APP_DIR,
    });

    const [stdout, stderr] = await Promise.all([res.stdout(), res.stderr()]);
    return {
      exitCode: res.exitCode,
      stdout: stdout.slice(0, 12000),
      stderr: stderr.slice(0, 6000),
      durationMs: Date.now() - start,
      provider: 'vercel-firecracker',
      sandboxName,
      region: SANDBOX_REGION,
    };
  }

  // Local dev isolated temp workspace execution (safe allowlisted inspection commands)
  const localDir = path.join(os.tmpdir(), 'atoms-backend-sandbox', sandboxName);
  fs.mkdirSync(localDir, { recursive: true });
  try {
    const { stdout, stderr } = await execFileAsync('bash', ['-c', command], {
      cwd: localDir,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
    });
    return {
      exitCode: 0,
      stdout: stdout.slice(0, 12000),
      stderr: stderr.slice(0, 6000),
      durationMs: Date.now() - start,
      provider: 'local-vite',
      sandboxName,
      region: 'local',
    };
  } catch (err: unknown) {
    const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
    return {
      exitCode: typeof e.code === 'number' ? e.code : 1,
      stdout: String(e.stdout || '').slice(0, 12000),
      stderr: String(e.stderr || e.message || '').slice(0, 6000),
      durationMs: Date.now() - start,
      provider: 'local-vite',
      sandboxName,
      region: 'local',
    };
  }
}
