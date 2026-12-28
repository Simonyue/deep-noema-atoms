'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ExternalLink, X } from 'lucide-react';

interface StandaloneAppClientProps {
  projectId: string;
  snapshotId: string;
  projectTitle: string;
  version: number;
}

export function StandaloneAppClient({
  projectId,
  snapshotId,
  projectTitle,
  version,
}: StandaloneAppClientProps) {
  const [showBadge, setShowBadge] = useState(true);

  const renderUrl = `/api/sandbox/${encodeURIComponent(projectId)}/render?snapshotId=${encodeURIComponent(snapshotId)}&inspect=0`;

  return (
    <div className="w-screen h-screen overflow-hidden relative bg-white">
      <iframe
        title={projectTitle}
        src={renderUrl}
        sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-same-origin"
        className="w-full h-full border-0"
      />

      {showBadge && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-[#1d1d1f]/90 text-white text-xs shadow-xl backdrop-blur-md border border-white/10">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="text-zinc-300">Built with DeepNoema Atoms</span>
          <span className="text-zinc-600">·</span>
          <Link
            href={`/project/${projectId}`}
            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium"
          >
            工作台 (v{version})
            <ExternalLink className="w-3 h-3" />
          </Link>
          <button
            onClick={() => setShowBadge(false)}
            className="p-0.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition"
            title="隐藏徽章"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
