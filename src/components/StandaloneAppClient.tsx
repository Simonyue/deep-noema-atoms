'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, X } from 'lucide-react';
import { compileProjectToHtml } from '@/lib/sandbox/compiler';
import type { ProjectFile } from '@/lib/types';

interface StandaloneAppClientProps {
  projectId: string;
  projectTitle: string;
  version: number;
  files: ProjectFile[];
}

export function StandaloneAppClient({
  projectId,
  projectTitle,
  version,
  files,
}: StandaloneAppClientProps) {
  const [showBadge, setShowBadge] = useState(true);

  const compiled = useMemo(
    () =>
      compileProjectToHtml({
        projectId,
        files,
        interactiveInspector: false,
      }),
    [projectId, files]
  );

  return (
    <div className="w-screen h-screen overflow-hidden relative bg-white">
      <iframe
        title={projectTitle}
        srcDoc={compiled.html}
        sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"
        className="w-full h-full border-0"
      />

      {showBadge && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-zinc-950/90 text-white text-xs shadow-xl backdrop-blur-sm border border-zinc-800">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="text-zinc-300">Built with DeepNoema Atoms</span>
          <span className="text-zinc-600">·</span>
          <Link
            href={`/project/${projectId}`}
            className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200 font-medium"
          >
            打开工作台 (v{version})
            <ExternalLink className="w-3 h-3" />
          </Link>
          <button
            onClick={() => setShowBadge(false)}
            className="p-0.5 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
            title="隐藏徽章"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
