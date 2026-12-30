'use client';

import { useState } from 'react';
import type { DocSourceOutput } from '@/lib/bedrock-kb-types';

export type { DocSourceOutput };

function scoreLabel(score: number) {
  if (score >= 0.7) return { text: `${Math.round(score * 100)}%`, cls: 'text-green-700 bg-green-50 border-green-200' };
  if (score >= 0.4) return { text: `${Math.round(score * 100)}%`, cls: 'text-amber-700 bg-amber-50 border-amber-200' };
  return { text: `${Math.round(score * 100)}%`, cls: 'text-gray-500 bg-gray-100 border-gray-200' };
}

export function DocSourcesCard({ output }: { output: DocSourceOutput }) {
  const [expanded, setExpanded] = useState(false);

  if (output.chunks.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-500 flex items-center gap-2">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
          <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        No relevant documents found for &ldquo;{output.query}&rdquo;.
      </div>
    );
  }

  const visible = expanded ? output.chunks : output.chunks.slice(0, 3);
  const hidden = output.chunks.length - 3;

  return (
    <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm space-y-2.5">
      <div className="flex items-center gap-2">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-indigo-500 shrink-0">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
        <p className="font-semibold text-gray-700">Documents: {output.query}</p>
        <span className="ml-auto text-xs text-gray-400">{output.chunks.length} chunk{output.chunks.length !== 1 ? 's' : ''}</span>
      </div>

      <ul className="space-y-2">
        {visible.map((chunk, i) => {
          const badge = scoreLabel(chunk.score);
          return (
            <li key={i} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-gray-700 truncate flex-1" title={chunk.source.fileName}>
                  {chunk.source.fileName}
                </span>
                <span className={`text-xs rounded-full px-2 py-0.5 border font-mono shrink-0 ${badge.cls}`}>
                  {badge.text}
                </span>
              </div>
              <p className="text-xs text-gray-500 line-clamp-3 leading-relaxed">{chunk.text}</p>
            </li>
          );
        })}
      </ul>

      {!expanded && hidden > 0 && (
        <button
          onClick={() => setExpanded(true)}
          className="text-xs text-blue-600 hover:underline"
        >
          Show {hidden} more chunk{hidden > 1 ? 's' : ''}
        </button>
      )}
    </div>
  );
}
