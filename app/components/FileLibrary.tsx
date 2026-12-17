'use client';

import { useState, useEffect, useCallback } from 'react';

type FileEntry = { key: string; name: string; size: number; lastModified: string };

function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileLibrary({
  sessionId,
  refreshKey,
}: {
  sessionId: string;
  refreshKey: number;
}) {
  const [tab, setTab] = useState<'session' | 'global'>('session');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    if (!sessionId && tab === 'session') return;
    setLoading(true);
    try {
      const qs =
        tab === 'session'
          ? `scope=session&sessionId=${encodeURIComponent(sessionId)}`
          : 'scope=global';
      const res = await fetch(`/api/files?${qs}`);
      if (!res.ok) throw new Error();
      const { files: f } = await res.json() as { files: FileEntry[] };
      setFiles(f);
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [tab, sessionId, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadFiles(); }, [loadFiles]);

  const deleteFile = async (key: string) => {
    setDeleting(key);
    try {
      await fetch(`/api/files?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
      setFiles((prev) => prev.filter((f) => f.key !== key));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        {(['session', 'global'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 text-xs rounded-lg px-2 py-1 font-medium transition-colors ${
              tab === t
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
          >
            {t === 'session' ? 'My Files' : 'Global'}
          </button>
        ))}
      </div>

      {loading && (
        <p className="text-xs text-gray-400 text-center py-2">Loading…</p>
      )}

      {!loading && files.length === 0 && (
        <p className="text-xs text-gray-400 text-center py-3">
          {tab === 'session' ? 'No files uploaded yet' : 'No global documents'}
        </p>
      )}

      {!loading && files.length > 0 && (
        <ul className="space-y-1">
          {files.map((f) => (
            <li
              key={f.key}
              className="flex items-center gap-2 text-xs rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gray-400">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <span className="flex-1 text-gray-700 truncate" title={f.name}>
                {f.name}
              </span>
              <span className="text-gray-400 shrink-0 font-mono">{fmtSize(f.size)}</span>
              {tab === 'session' && (
                <button
                  onClick={() => deleteFile(f.key)}
                  disabled={deleting === f.key}
                  title="Delete"
                  className="text-gray-300 hover:text-red-500 disabled:opacity-40 transition-colors shrink-0"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                    <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                  </svg>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
