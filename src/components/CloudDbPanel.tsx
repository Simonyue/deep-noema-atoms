'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Database, RefreshCw, Trash2, Download, Loader2, Inbox } from 'lucide-react';
import type { AppRecordDTO } from '@/lib/types';

interface CloudDbPanelProps {
  projectId: string;
  refreshSignal: number;
  onCountChange?: (total: number) => void;
}

export function CloudDbPanel({ projectId, refreshSignal, onCountChange }: CloudDbPanelProps) {
  const [collections, setCollections] = useState<Record<string, AppRecordDTO[]>>({});
  const [activeCollection, setActiveCollection] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/apps/${projectId}/data`);
      if (!res.ok) return;
      const json = await res.json();
      const cols: Record<string, AppRecordDTO[]> = json.collections || {};
      setCollections(cols);
      onCountChange?.(json.totalRecords ?? 0);
      const names = Object.keys(cols);
      setActiveCollection((prev) => (prev && cols[prev] ? prev : names[0] || ''));
    } finally {
      setLoading(false);
    }
  }, [projectId, onCountChange]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, refreshSignal]);

  const handleDeleteRow = async (col: string, id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/apps/${projectId}/data/${encodeURIComponent(col)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleClearCollection = async (col: string) => {
    setBusyId(`clear:${col}`);
    try {
      await fetch(`/api/apps/${projectId}/data/${encodeURIComponent(col)}`, {
        method: 'DELETE',
      });
      await fetchAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleExportJson = () => {
    if (!activeCollection) return;
    const rows = collections[activeCollection] || [];
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCollection}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const collectionNames = Object.keys(collections);
  const activeRows = activeCollection ? collections[activeCollection] || [] : [];
  const dynamicColumns = Array.from(
    new Set(activeRows.flatMap((r) => Object.keys(r.data || {})))
  ).slice(0, 8);

  return (
    <div className="h-full flex flex-col bg-[#f5f5f7]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-black/[0.06] bg-white/85 backdrop-blur-md">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f]">
          <Database className="w-3.5 h-3.5 text-[#0071e3]" />
          <span>Cloud DB</span>
          <span className="text-[11px] font-normal text-zinc-400">· Postgres</span>
        </div>

        <div className="flex items-center gap-1.5">
          {activeCollection && (
            <>
              <button
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-black/[0.08] bg-white text-xs text-zinc-600 hover:bg-zinc-50 transition"
              >
                <Download className="w-3 h-3" />
                JSON
              </button>
              <button
                onClick={() => handleClearCollection(activeCollection)}
                disabled={busyId === `clear:${activeCollection}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-xs text-rose-600 hover:bg-rose-100 transition disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                清空
              </button>
            </>
          )}
          <button
            onClick={fetchAll}
            disabled={loading}
            className="p-1.5 rounded-full border border-black/[0.08] bg-white text-zinc-600 hover:text-[#1d1d1f] transition"
            title="刷新"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && collectionNames.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-4 h-4 animate-spin text-[#0071e3]" />
        </div>
      ) : collectionNames.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-zinc-400">
          <Inbox className="w-6 h-6" />
          <span className="text-xs font-medium text-zinc-500">暂无数据记录</span>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-black/[0.05] bg-white/60 overflow-x-auto">
            {collectionNames.map((col) => (
              <button
                key={col}
                onClick={() => setActiveCollection(col)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono transition shrink-0 ${
                  activeCollection === col
                    ? 'bg-[#1d1d1f] text-white font-medium'
                    : 'bg-white border border-black/[0.07] text-zinc-600 hover:border-zinc-300'
                }`}
              >
                <span>{col}</span>
                <span className="opacity-65 text-[10px]">{collections[col].length}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto p-4">
            <div className="rounded-2xl border border-black/[0.06] bg-white overflow-x-auto shadow-[0_1px_6px_rgba(0,0,0,0.03)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-zinc-50/80 border-b border-black/[0.05] text-zinc-400">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium font-mono">id</th>
                    {dynamicColumns.map((col) => (
                      <th key={col} className="px-3.5 py-2.5 font-medium font-mono">
                        {col}
                      </th>
                    ))}
                    <th className="px-3.5 py-2.5 font-medium text-right" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04]">
                  {activeRows.map((row) => (
                    <tr key={row.id} className="hover:bg-zinc-50/70 transition">
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {row.id.slice(0, 12)}
                      </td>
                      {dynamicColumns.map((col) => {
                        const val = row.data[col];
                        const display =
                          val === null || val === undefined
                            ? '—'
                            : typeof val === 'object'
                              ? JSON.stringify(val)
                              : String(val);
                        return (
                          <td
                            key={col}
                            className="px-3.5 py-2.5 text-[#1d1d1f] max-w-[240px] truncate"
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteRow(activeCollection, row.id)}
                          disabled={busyId === row.id}
                          className="text-rose-600 hover:underline text-xs disabled:opacity-40"
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
