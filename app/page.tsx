'use client';

import { useChat } from '@ai-sdk/react';
import { lastAssistantMessageIsCompleteWithToolCalls } from 'ai';
import { useEffect, useRef, useState } from 'react';
import { MessageBubble } from './components/MessageBubble';
import { StatusIndicator } from './components/StatusIndicator';
import { SuggestedPrompts } from './components/SuggestedPrompts';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { DEFAULT_MODEL_KEY, getModel, type SamplingSettings } from '@/lib/models';
import { getBrowserLocation } from '@/lib/location';

const STORAGE_KEY = 'agentforge-chat';
const SETTINGS_KEY = 'agentforge-settings';
const SESSION_KEY = 'agentforge-session';

export default function ChatPage() {
  const [input, setInput] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [modelKey, setModelKey] = useState(DEFAULT_MODEL_KEY);
  const [settings, setSettings] = useState<SamplingSettings>({});
  const [sessionId, setSessionId] = useState('');

  // onToolCall is captured once by useChat, so read the latest model/settings through a ref.
  const bodyRef = useRef({ modelKey, settings, sessionId });
  bodyRef.current = { modelKey, settings, sessionId };

  const { messages, sendMessage, stop, status, setMessages, error, addToolOutput } = useChat({
    // Resubmit once every tool call in the last reply has an output, so the agent loop continues.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    // Client-side tools (no server execute). Don't await addToolOutput here: it can deadlock the chat.
    onToolCall: async ({ toolCall }) => {
      if (toolCall.dynamic || toolCall.toolName !== 'getUserLocation') return;
      // The output may land after the stream ends, so pass the request body for the resend.
      const options = { body: bodyRef.current };
      try {
        const output = await getBrowserLocation();
        addToolOutput({ tool: 'getUserLocation', toolCallId: toolCall.toolCallId, output, options });
      } catch (err) {
        addToolOutput({
          tool: 'getUserLocation',
          toolCallId: toolCall.toolCallId,
          state: 'output-error',
          errorText: err instanceof Error ? err.message : String(err),
          options,
        });
      }
    },
  });
  const isLoading = status === 'streaming' || status === 'submitted';

  // Restore persisted messages and settings after mount (client-only)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setMessages(JSON.parse(stored));
      const storedSettings = localStorage.getItem(SETTINGS_KEY);
      if (storedSettings) {
        const parsed = JSON.parse(storedSettings);
        setModelKey(getModel(parsed.modelKey).key);
        setSettings(parsed.settings ?? {});
      }
      let sid = localStorage.getItem(SESSION_KEY) ?? '';
      if (!sid) {
        sid = crypto.randomUUID();
        localStorage.setItem(SESSION_KEY, sid);
      }
      setSessionId(sid);
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ modelKey, settings }));
    } catch {}
  }, [hydrated, modelKey, settings]);

  // Each request carries the current model, sampling settings, and session ID.
  const send = (text: string) => sendMessage({ text }, { body: { modelKey, settings, sessionId } });

  // Persist messages to localStorage on every change
  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    }
  }, [messages]);

  // Scroll-to-bottom
  const listRef = useRef<HTMLDivElement>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollToBottom = () => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  };

  // Auto-scroll when new messages arrive, only if already near the bottom
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom < 100) scrollToBottom();
  }, [messages]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distFromBottom > 100);
  };

  // Clear chat
  const clearChat = () => {
    setMessages([]);
    localStorage.removeItem(STORAGE_KEY);
    setShowScrollBtn(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    send(input);
    setInput('');
  };

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        sessionId={sessionId}
        modelKey={modelKey}
        settings={settings}
        onModelChange={(key) => { setModelKey(key); setSettings({}); }}
        onSettingsChange={setSettings}
        disabled={isLoading}
      />

      <div className="flex-1 flex flex-col min-w-0 relative">
        <Header
          onClear={clearChat}
          onMenuToggle={() => setSidebarOpen((o) => !o)}
          disabled={isLoading}
          showClear={hydrated && messages.length > 0}
        />

        <div
          ref={listRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto"
        >
          <div className="max-w-2xl mx-auto px-4 pt-4 pb-4 space-y-4">
            {hydrated && messages.length === 0 && (
              <SuggestedPrompts onSelect={send} disabled={isLoading} />
            )}
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
            <StatusIndicator messages={messages} status={status} />
            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <span className="font-semibold">Request failed:</span> {error.message}
              </div>
            )}
          </div>
        </div>

        {showScrollBtn && (
          <div className="absolute bottom-20 left-0 right-0 flex justify-center pointer-events-none z-10">
            <button
              onClick={scrollToBottom}
              className="pointer-events-auto bg-white border border-gray-200 rounded-full w-8 h-8 flex items-center justify-center shadow-md hover:shadow-lg text-gray-500 hover:text-gray-700 transition-all"
              title="Scroll to bottom"
            >
              ↓
            </button>
          </div>
        )}

        <div className="shrink-0 bg-white border-t border-gray-100">
          <form onSubmit={handleSubmit} className="max-w-2xl mx-auto flex gap-2 p-4">
            <input
              className="flex-1 border border-gray-300 rounded-full px-4 py-2 text-sm outline-none focus:border-blue-500"
              value={input}
              placeholder="Type a message…"
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
            />
            {isLoading ? (
              <button
                type="button"
                onClick={stop}
                className="bg-red-500 text-white rounded-full px-5 py-2 text-sm font-medium hover:bg-red-600 transition-colors"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="bg-blue-600 text-white rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50 hover:bg-blue-700 transition-colors"
              >
                Send
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
