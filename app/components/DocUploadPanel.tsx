'use client';

import { useState, useRef, useCallback } from 'react';

type UploadPhase = 'idle' | 'uploading' | 'syncing' | 'done' | 'error';

const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);
const ALLOWED_EXTS = ['.pdf', '.docx', '.txt'];
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

async function pollUntilComplete(jobId: string, onProgress: (p: number) => void) {
  for (let i = 0; i < 40; i++) {
    await new Promise<void>((r) => setTimeout(r, 3000));
    const res = await fetch(`/api/ingest?jobId=${encodeURIComponent(jobId)}`);
    if (!res.ok) continue;
    const { status, failureReasons } = await res.json() as { status: string; failureReasons: string[] };
    if (status === 'COMPLETE') return;
    if (status === 'FAILED') throw new Error(failureReasons[0] ?? 'Ingestion failed');
    onProgress(70 + Math.min(25, i * 2));
  }
  throw new Error('Ingestion timed out after 2 minutes');
}

export function DocUploadPanel({
  sessionId,
  onUploaded,
}: {
  sessionId: string;
  onUploaded: () => void;
}) {
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [fileName, setFileName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadFile = useCallback(
    async (file: File) => {
      if (!sessionId) {
        setErrorMsg('Session not ready — please wait a moment.');
        setPhase('error');
        return;
      }
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      if (!ALLOWED_TYPES.has(file.type) && !ALLOWED_EXTS.includes(ext)) {
        setErrorMsg('Only PDF, DOCX, and TXT files are supported.');
        setPhase('error');
        return;
      }
      if (file.size > MAX_BYTES) {
        setErrorMsg('File must be under 10 MB.');
        setPhase('error');
        return;
      }

      setPhase('uploading');
      setFileName(file.name);
      setErrorMsg('');
      setProgress(10);

      try {
        // 1. Get presigned URL (server also creates the .metadata.json sidecar)
        const metaRes = await fetch(
          `/api/upload?fileName=${encodeURIComponent(file.name)}&sessionId=${encodeURIComponent(sessionId)}&contentType=${encodeURIComponent(file.type || 'application/octet-stream')}`,
        );
        if (!metaRes.ok) throw new Error(await metaRes.text());
        const { url } = await metaRes.json() as { url: string; key: string };
        setProgress(30);

        // 2. PUT file directly to S3 (browser → S3, bypasses Vercel size limit)
        const putRes = await fetch(url, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
        });
        if (!putRes.ok) throw new Error(`S3 upload failed (${putRes.status})`);
        setProgress(60);

        // 3. Trigger KB ingestion job
        setPhase('syncing');
        setProgress(65);
        const ingestRes = await fetch('/api/ingest', { method: 'POST' });
        if (!ingestRes.ok) throw new Error(await ingestRes.text());
        const { jobId } = await ingestRes.json() as { jobId: string };

        // 4. Poll until the ingestion job completes
        await pollUntilComplete(jobId, setProgress);
        setProgress(100);
        setPhase('done');
        onUploaded();
        setTimeout(() => { setPhase('idle'); setProgress(0); setFileName(''); }, 2500);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
        setPhase('error');
      }
    },
    [sessionId, onUploaded],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file) uploadFile(file);
    },
    [uploadFile],
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
    e.target.value = '';
  };

  if (phase === 'uploading' || phase === 'syncing') {
    return (
      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 space-y-2">
        <p className="text-xs font-medium text-blue-700 truncate">
          {phase === 'syncing' ? 'Syncing with knowledge base…' : `Uploading ${fileName}…`}
        </p>
        <div className="w-full bg-blue-100 rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-blue-500 h-1.5 rounded-full transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-blue-500">{progress}%</p>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-xs text-green-700 font-medium flex items-center gap-2">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
          <polyline points="20 6 9 17 4 12" />
        </svg>
        Synced — ready to query
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onDragEnter={(e) => e.preventDefault()}
        onClick={() => fileInputRef.current?.click()}
        className="rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 hover:bg-gray-100 hover:border-gray-300 transition-colors px-4 py-5 text-center cursor-pointer"
      >
        <div className="text-xl mb-1.5">📄</div>
        <p className="text-xs font-medium text-gray-600 mb-0.5">Drop a file or click to upload</p>
        <p className="text-xs text-gray-400">PDF · DOCX · TXT — max 10 MB</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt"
          className="hidden"
          onChange={handleChange}
        />
      </div>
      {phase === 'error' && errorMsg && (
        <p className="text-xs text-red-600 px-1">{errorMsg}</p>
      )}
    </div>
  );
}
