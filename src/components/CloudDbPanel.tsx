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

  // Derive table columns dynamically from JSONB payloads
  const dynamicColumns = Array.from(
    new Set(activeRows.flatMap((r) => Object.keys(r.data || {})))
  ).slice(0, 8);

  return (
    <div className="h-full flex flex-col bg-zinc-50/50">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-zinc-200 bg-white">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
            <Database className="w-3.5 h-3.5 text-indigo-600" />
            Mini Atoms Cloud DB
          </div>
          <span className="text-[11px] text-zinc-400">Neon PostgreSQL · 实时持久化</span>
        </div>

        <div className="flex items-center gap-2">
          {activeCollection && (
            <>
              <button
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 bg-white text-xs text-zinc-600 hover:bg-zinc-50 transition"
              >
                <Download className="w-3 h-3" />
                导出 JSON
              </button>
              <button
                onClick={() => handleClearCollection(activeCollection)}
                disabled={busyId === `clear:${activeCollection}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50/60 text-xs text-rose-700 hover:bg-rose-100/70 transition disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                清空表
              </button>
            </>
          )}
          <button
            onClick={fetchAll}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 bg-white text-xs text-zinc-700 hover:bg-zinc-50 transition"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </button>
        </div>
      </div>

      {/* Body */}
      {loading && collectionNames.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
          正在读取云端数据库...
        </div>
      ) : collectionNames.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-center text-zinc-400">
            <Inbox className="w-5 h-5" />
          </div>
          <div className="text-sm font-medium text-zinc-800">暂无云端业务数据记录</div>
          <p className="text-xs text-zinc-500 max-w-sm leading-relaxed">
            当你的应用调用内置 <code className="px-1 py-0.5 rounded bg-zinc-200/70 font-mono text-zinc-800">window.atomsDB</code> 新增、修改数据时，所有持久化记录会实时呈现在这里。
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Collection tabs */}
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-zinc-200/80 bg-zinc-50 overflow-x-auto">
            {collectionNames.map((col) => (
              <button
                key={col}
                onClick={() => setActiveCollection(col)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono transition shrink-0 ${
                  activeCollection === col
                    ? 'bg-zinc-900 text-white font-medium'
                    : 'bg-white border border-zinc-200 text-zinc-600 hover:border-zinc-300'
                }`}
              >
                <span>{col}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    activeCollection === col
                      ? 'bg-zinc-700 text-zinc-200'
                      : 'bg-zinc-100 text-zinc-500'
                  }`}
                >
                  {collections[col].length}
                </span>
              </button>
            ))}
          </div>

          {/* Table */}
          <div className="flex-1 overflow-auto p-4">
            <div className="rounded-xl border border-zinc-200 bg-white overflow-x-auto shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500">
                  <tr>
                    <th className="px-3 py-2.5 font-medium font-mono">id</th>
                    {dynamicColumns.map((col) => (
                      <th key={col} className="px-3 py-2.5 font-medium font-mono">
                        {col}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {activeRows.map((row) => (
                    <tr key={row.id} className="hover:bg-zinc-50/70 transition">
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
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
                            className="px-3 py-2 text-zinc-800 max-w-[240px] truncate"
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteRow(activeCollection, row.id)}
                          disabled={busyId === row.id}
                          className="text-rose-600 hover:text-rose-800 hover:underline text-xs disabled:opacity-40"
                        >
                          {busyId === row.id ? '删除中...' : '删除'}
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
