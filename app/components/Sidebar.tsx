'use client';

import { useState } from 'react';
import { SettingsPanel } from './SettingsPanel';
import { DocUploadPanel } from './DocUploadPanel';
import { FileLibrary } from './FileLibrary';
import type { SamplingSettings } from '@/lib/models';

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="13" height="13" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-90' : ''}`}
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gray-400">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function DocsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gray-400">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

export type ChatMode = 'general' | 'documents';

export function Sidebar({
  open,
  onClose,
  sessionId,
  chatMode,
  onChatModeChange,
  modelKey,
  settings,
  onModelChange,
  onSettingsChange,
  disabled,
}: {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  chatMode: ChatMode;
  onChatModeChange: (mode: ChatMode) => void;
  modelKey: string;
  settings: SamplingSettings;
  onModelChange: (key: string) => void;
  onSettingsChange: (s: SamplingSettings) => void;
  disabled: boolean;
}) {
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [docsOpen, setDocsOpen] = useState(true);
  const [fileRefreshKey, setFileRefreshKey] = useState(0);

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 bg-black/20 z-10 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        style={{ width: open ? 272 : 0 }}
        className={[
          'flex flex-col bg-white overflow-hidden shrink-0 transition-[width] duration-200 ease-in-out',
          open ? 'border-r border-gray-100' : '',
          // Mobile: overlay drawer, ignores the width-based show/hide
          'max-md:!w-72 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-20 max-md:border-r max-md:border-gray-100',
          open ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
          'max-md:transition-transform max-md:duration-200',
        ].join(' ')}
      >
        {/* Brand header */}
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-gray-100 shrink-0">
          <div className="w-7 h-7 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center text-white text-sm font-bold shadow-sm shrink-0">
            ⚡
          </div>
          <div>
            <p className="text-sm font-bold text-gray-900 leading-none">AgentForge</p>
            <p className="text-xs text-gray-400 mt-0.5">AI Assistant</p>
          </div>
        </div>

        {/* Chat mode toggle */}
        <div className="px-3 py-2.5 border-b border-gray-100 shrink-0">
          <div className="flex rounded-lg bg-gray-100 p-0.5">
            <button
              onClick={() => onChatModeChange('general')}
              disabled={disabled}
              className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 rounded-md transition-all disabled:opacity-50 ${
                chatMode === 'general'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="2" y1="12" x2="22" y2="12" />
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              General
            </button>
            <button
              onClick={() => onChatModeChange('documents')}
              disabled={disabled}
              className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 rounded-md transition-all disabled:opacity-50 ${
                chatMode === 'documents'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              Documents
            </button>
          </div>
        </div>

        {/* Sections */}
        <div className="flex-1 overflow-y-auto">

          {/* Model & Settings */}
          <div className="border-b border-gray-100">
            <button
              onClick={() => setSettingsOpen((o) => !o)}
              className="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-gray-50 transition-colors group"
            >
              <SettingsIcon />
              <span className="flex-1 text-xs font-semibold text-gray-500 uppercase tracking-wider group-hover:text-gray-700 transition-colors">
                Model & Settings
              </span>
              <ChevronIcon open={settingsOpen} />
            </button>
            {settingsOpen && (
              <div className="px-3 pb-3">
                <SettingsPanel
                  modelKey={modelKey}
                  settings={settings}
                  onModelChange={onModelChange}
                  onSettingsChange={onSettingsChange}
                  disabled={disabled}
                />
              </div>
            )}
          </div>

          {/* Documents */}
          <div className={chatMode === 'general' ? 'opacity-50 pointer-events-none select-none' : ''}>
            <button
              onClick={() => setDocsOpen((o) => !o)}
              className="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-gray-50 transition-colors group"
            >
              <DocsIcon />
              <span className="flex-1 text-xs font-semibold text-gray-500 uppercase tracking-wider group-hover:text-gray-700 transition-colors">
                Documents
              </span>
              <ChevronIcon open={docsOpen} />
            </button>
            {chatMode === 'general' && (
              <p className="px-4 pb-2.5 text-xs text-gray-400">
                Switch to Documents mode to upload and search files.
              </p>
            )}
            {docsOpen && chatMode === 'documents' && (
              <div className="px-3 pb-4 space-y-3">
                <DocUploadPanel
                  sessionId={sessionId}
                  onUploaded={() => setFileRefreshKey((k) => k + 1)}
                />
                <FileLibrary sessionId={sessionId} refreshKey={fileRefreshKey} />
              </div>
            )}
          </div>

        </div>
      </aside>
    </>
  );
}
