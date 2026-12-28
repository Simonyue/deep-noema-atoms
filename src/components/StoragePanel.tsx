'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Database, HardDrive, RefreshCw, Trash2, Download, Loader2, Inbox } from 'lucide-react';
import type { AppRecordDTO } from '@/lib/types';

interface StoragePanelProps {
  projectId: string;
  refreshSignal: number;
  onCountChange?: (total: number) => void;
  onDataMutated?: () => void;
}

interface LocalStorageEntry {
  key: string;
  rawValue: string;
  parsedPreview: string;
  itemCount?: number;
}

const STUDIO_INTERNAL_PREFIX = 'atoms_studio_';

function readAppLocalStorage(projectId: string): LocalStorageEntry[] {
  if (typeof window === 'undefined') return [];
  const entries: LocalStorageEntry[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key || key.startsWith(STUDIO_INTERNAL_PREFIX)) continue;
    const rawValue = window.localStorage.getItem(key) ?? '';
    let parsedPreview = rawValue;
    let itemCount: number | undefined;
    try {
      const parsed = JSON.parse(rawValue);
      if (Array.isArray(parsed)) {
        itemCount = parsed.length;
        parsedPreview = JSON.stringify(parsed, null, 2);
      } else if (typeof parsed === 'object' && parsed !== null) {
        parsedPreview = JSON.stringify(parsed, null, 2);
      }
    } catch {
      // plain string
    }
    entries.push({ key, rawValue, parsedPreview, itemCount });
  }
  return entries.sort((a, b) => {
    const aMine = a.key.includes(projectId) ? 0 : 1;
    const bMine = b.key.includes(projectId) ? 0 : 1;
    if (aMine !== bMine) return aMine - bMine;
    return a.key.localeCompare(b.key);
  });
}

export function StoragePanel({ projectId, refreshSignal, onCountChange, onDataMutated }: StoragePanelProps) {
  const [subTab, setSubTab] = useState<'local' | 'cloud'>('local');
  const [localEntries, setLocalEntries] = useState<LocalStorageEntry[]>([]);
  const [collections, setCollections] = useState<Record<string, AppRecordDTO[]>>({});
  const [activeCollection, setActiveCollection] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [initializedTab, setInitializedTab] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const local = readAppLocalStorage(projectId);
    setLocalEntries(local);

    try {
      const res = await fetch(`/api/apps/${projectId}/data`);
      let cloudTotal = 0;
      if (res.ok) {
        const json = await res.json();
        const cols: Record<string, AppRecordDTO[]> = json.collections || {};
        setCollections(cols);
        cloudTotal = json.totalRecords ?? 0;
        const names = Object.keys(cols);
        setActiveCollection((prev) => (prev && cols[prev] ? prev : names[0] || ''));

        if (!initializedTab) {
          setInitializedTab(true);
          if (local.length === 0 && cloudTotal > 0) {
            setSubTab('cloud');
          } else {
            setSubTab('local');
          }
        }
      }
      const localCount = local.reduce((sum, e) => sum + (e.itemCount ?? 1), 0);
      onCountChange?.(localCount + cloudTotal);
    } finally {
      setLoading(false);
    }
  }, [projectId, onCountChange, initializedTab]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll, refreshSignal]);

  const handleDeleteLocalKey = (key: string) => {
    window.localStorage.removeItem(key);
    fetchAll();
    onDataMutated?.();
  };

  const handleClearAppLocalStorage = () => {
    for (const entry of localEntries) {
      window.localStorage.removeItem(entry.key);
    }
    fetchAll();
    onDataMutated?.();
  };

  const handleDeleteRow = async (col: string, id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/apps/${projectId}/data/${encodeURIComponent(col)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchAll();
      onDataMutated?.();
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
      onDataMutated?.();
    } finally {
      setBusyId(null);
    }
  };

  const handleExportJson = () => {
    const payload =
      subTab === 'local'
        ? Object.fromEntries(localEntries.map((e) => [e.key, e.rawValue]))
        : collections[activeCollection] || [];
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = subTab === 'local' ? 'local-storage.json' : `${activeCollection || 'cloud-db'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const collectionNames = Object.keys(collections);
  const activeRows = activeCollection ? collections[activeCollection] || [] : [];
  const dynamicColumns = Array.from(
    new Set(activeRows.flatMap((r) => Object.keys(r.data || {})))
  ).slice(0, 8);
  const cloudTotalCount = Object.values(collections).reduce((a, b) => a + b.length, 0);

  return (
    <div className="h-full flex flex-col bg-[#f5f5f7]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-black/[0.06] bg-white/85 backdrop-blur-md">
        <div className="inline-flex items-center p-0.5 rounded-full bg-zinc-200/65 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('local')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-medium transition ${
              subTab === 'local' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 text-[#0071e3]" />
            <span>Local Storage</span>
            <span className="font-mono text-[10px] text-zinc-400">{localEntries.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cloud')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-medium transition ${
              subTab === 'cloud' ? 'bg-white text-[#1d1d1f] shadow-2xs' : 'text-zinc-500'
            }`}
          >
            <Database className="w-3.5 h-3.5 text-emerald-600" />
            <span>Cloud DB</span>
            <span className="font-mono text-[10px] text-zinc-400">{cloudTotalCount}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {((subTab === 'local' && localEntries.length > 0) ||
            (subTab === 'cloud' && activeCollection)) && (
            <>
              <button
                onClick={handleExportJson}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-black/[0.08] bg-white text-xs text-zinc-600 hover:bg-zinc-50 transition"
              >
                <Download className="w-3 h-3" />
                JSON
              </button>
              <button
                onClick={
                  subTab === 'local'
                    ? handleClearAppLocalStorage
                    : () => handleClearCollection(activeCollection)
                }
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

      {/* LOCAL STORAGE VIEW */}
      {subTab === 'local' ? (
        localEntries.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-zinc-400 p-6 text-center">
            <HardDrive className="w-6 h-6" />
            <span className="text-xs font-medium text-zinc-500">当前浏览器 localStorage 暂无应用数据</span>
          </div>
        ) : (
          <div className="flex-1 overflow-auto p-4 space-y-3">
            {localEntries.map((entry) => (
              <div
                key={entry.key}
                className="rounded-2xl border border-black/[0.06] bg-white overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,0.03)]"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-black/[0.05] bg-zinc-50/70">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-[#1d1d1f] truncate">
                      {entry.key}
                    </span>
                    {entry.key.includes(projectId) && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-medium shrink-0">
                        当前项目
                      </span>
                    )}
                    {entry.itemCount !== undefined && (
                      <span className="px-2 py-0.5 rounded-full bg-[#0071e3]/10 text-[#0071e3] text-[10px] font-mono">
                        {entry.itemCount} items
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => handleDeleteLocalKey(entry.key)}
                    className="text-rose-600 hover:underline text-xs shrink-0"
                  >
                    删除键
                  </button>
                </div>
                <pre className="p-3.5 text-[11px] font-mono text-zinc-700 overflow-x-auto max-h-64 leading-relaxed">
                  {entry.parsedPreview}
                </pre>
              </div>
            ))}
          </div>
        )
      ) : loading && collectionNames.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-4 h-4 animate-spin text-[#0071e3]" />
        </div>
      ) : collectionNames.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-zinc-400">
          <Inbox className="w-6 h-6" />
          <span className="text-xs font-medium text-zinc-500">当前项目未写入云端数据库</span>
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
