import assert from 'node:assert/strict';
import { AgentStreamParser } from '../src/lib/agents/xml-parser';
import { compileProjectToHtml } from '../src/lib/sandbox/compiler';
import { applyInstantTextPatch } from '../src/lib/sandbox/instant-edit';

// 1. Test XML Stream Parser across split chunk boundaries + accidental markdown fences
{
  const events: string[] = [];
  const parser = new AgentStreamParser({
    onThoughtDelta: () => events.push('thought'),
    onFileStart: (p) => events.push(`start:${p}`),
    onFileDone: (op) => events.push(`done:${op.path}:${op.action}`),
    onDbInit: (init) => events.push(`db:${init.collection}:${init.records.length}`),
    onSummaryDelta: () => events.push('summary'),
  });

  const payload = `<thought>构建任务看板核心组件</thought>
<file path="src/App.tsx" action="write">
\`\`\`tsx
import React from 'react';
export default function App() { return <h1>Hello Atoms</h1>; }
\`\`\`
</file>
<db_init collection="tasks">
[{"title": "Test 1", "status": "todo"}, {"title": "Test 2", "status": "done"}]
</db_init>
<summary>完成初始构建</summary>
<suggestions>["增加搜索", "增加筛选"]</suggestions>`;

  // Push 7 characters at a time to stress-test arbitrary SSE chunk splits
  for (let i = 0; i < payload.length; i += 7) {
    parser.push(payload.slice(i, i + 7));
  }
  parser.flush();

  assert.equal(parser.thought.trim(), '构建任务看板核心组件');
  assert.equal(parser.files.length, 1);
  assert.equal(parser.files[0].path, 'src/App.tsx');
  assert.ok(!parser.files[0].content.includes('```'), 'Markdown code fences must be stripped');
  assert.ok(parser.files[0].content.includes('export default function App()'));
  assert.equal(parser.dbInits.length, 1);
  assert.equal(parser.dbInits[0].collection, 'tasks');
  assert.equal(parser.dbInits[0].records.length, 2);
  assert.equal(parser.summary.trim(), '完成初始构建');
  assert.deepEqual(parser.suggestions, ['增加搜索', '增加筛选']);
  assert.ok(events.includes('done:src/App.tsx:write'));
  console.log('[verify] ✓ AgentStreamParser passed (split-chunk + fence stripping + db_init)');
}

// 2. Test Zero-CDN Multi-File Compiler (valid + syntax error detection)
{
  const okRes = compileProjectToHtml({
    projectId: 'prj_test',
    files: [
      { path: 'src/types.ts', content: 'export interface Item { id: string; name: string; }' },
      {
        path: 'src/App.tsx',
        content: `import React from 'react';
import type { Item } from './types';
export default function App() {
  const item: Item = { id: '1', name: 'DeepNoema' };
  return <div className="p-4"><h1>{item.name}</h1></div>;
}`,
      },
    ],
  });
  assert.equal(okRes.ok, true);
  assert.ok(okRes.html.includes('/sandbox/vendor.js'));
  assert.ok(okRes.html.includes('/sandbox/tailwindcss-browser.js'));
  assert.ok(okRes.html.includes('window.atomsDB'));
  console.log('[verify] ✓ Sandbox compiler passed (valid multi-file TSX + zero-CDN HTML)');

  const errRes = compileProjectToHtml({
    projectId: 'prj_test',
    files: [{ path: 'src/App.tsx', content: 'export default function App() { return <div>broken; }' }],
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error?.phase, 'compile');
  assert.equal(errRes.error?.file, 'src/App.tsx');
  console.log('[verify] ✓ Sandbox compiler error trap passed (structured compile error)');
}

// 3. Test 0ms Visual Editor Instant Text Patch
{
  const files = [
    {
      path: 'src/components/Header.tsx',
      content: `export function HeroHeader() { return <h1>SprintFlow 任务看板</h1>; }`,
    },
    {
      path: 'src/App.tsx',
      content: `import { HeroHeader } from './components/Header'; export default function App() { return <HeroHeader />; }`,
    },
  ];
  const patched = applyInstantTextPatch(
    files,
    {
      tagName: 'H1',
      componentName: 'HeroHeader',
      textContent: 'SprintFlow 任务看板',
      className: '',
      selector: 'h1',
      outerHtmlSnippet: '<h1>SprintFlow 任务看板</h1>',
    },
    'DeepNoema 看板'
  );
  assert.equal(patched.applied, true);
  assert.equal(patched.changedFile, 'src/components/Header.tsx');
  assert.ok(patched.updatedFiles?.[0].content.includes('>DeepNoema 看板<'));
  console.log('[verify] ✓ Visual Editor 0ms instant text patch passed');
}

console.log('[verify] All core engine assertions passed!');
