'use client';

import { type UIMessage, isToolUIPart } from 'ai';
import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import { ToolOutput } from './ToolOutput';
import { GuardrailCard } from './GuardrailCard';
import type { GuardrailData } from '@/lib/guardrail-types';
import type { TokenUsage, QuotaExceededData } from '@/lib/usage-types';

// Action row shown under a message; hidden until the message (the `group`) is hovered
// or focused, but it keeps its height so the layout doesn't jump on hover.
function MessageActions({ text, align }: { text: string; align: 'left' | 'right' }) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={`flex mt-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity
        ${align === 'right' ? 'justify-end' : 'justify-start'}`}
    >
      <button
        onClick={() => {
          navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors
          ${copied ? 'text-green-600 bg-green-50' : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100'}`}
        title="Copy to clipboard"
      >
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function TokenBadge({ usage }: { usage: TokenUsage }) {
  return (
    <div className="flex items-center gap-1 mt-1 text-[10px] text-gray-400 select-none">
      <span title="Input tokens">↑ {usage.inputTokens.toLocaleString()}</span>
      <span className="text-gray-300">·</span>
      <span title="Output tokens">↓ {usage.outputTokens.toLocaleString()}</span>
      <span className="text-gray-300">tokens</span>
    </div>
  );
}

function AssistantBubble({ text, usage }: { text: string; usage?: TokenUsage }) {
  return (
    <div className="group">
      <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-white border border-gray-200 text-sm text-gray-800
        prose prose-sm max-w-none
        prose-headings:font-semibold prose-headings:text-gray-900 prose-headings:mt-3 prose-headings:mb-1
        prose-h1:text-lg prose-h2:text-base prose-h3:text-sm
        prose-p:my-1 prose-p:leading-relaxed
        prose-strong:font-semibold prose-strong:text-gray-900
        prose-em:italic prose-em:text-gray-700
        prose-ul:my-1 prose-ul:pl-4 prose-li:my-0.5
        prose-ol:my-1 prose-ol:pl-4
        prose-code:bg-gray-100 prose-code:text-pink-600 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-code:font-mono
        prose-pre:bg-gray-900 prose-pre:text-gray-100 prose-pre:rounded-xl prose-pre:p-3 prose-pre:text-xs prose-pre:overflow-x-auto
        prose-blockquote:border-l-4 prose-blockquote:border-blue-300 prose-blockquote:pl-3 prose-blockquote:text-gray-500 prose-blockquote:italic
        prose-a:text-blue-600 prose-a:underline prose-a:underline-offset-2
        prose-hr:border-gray-200">
        <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
      </div>
      {usage && <TokenBadge usage={usage} />}
      <MessageActions text={text} align="left" />
    </div>
  );
}

export function MessageBubble({ message }: { message: UIMessage }) {
  const isUser = message.role === 'user';

  // Extract usage once so AssistantBubble can receive it alongside the text part.
  const usagePart = message.parts.find((p) => p.type === 'data-usage') as
    | { data: TokenUsage }
    | undefined;

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className="max-w-xs lg:max-w-md space-y-2">
        {message.parts.map((part, i) => {
          if (part.type === 'text') {
            if (isUser) {
              return (
                <div key={i} className="group">
                  <div className="px-4 py-2 rounded-2xl rounded-br-sm bg-blue-600 text-white text-sm whitespace-pre-wrap">
                    {part.text}
                  </div>
                  <MessageActions text={part.text} align="right" />
                </div>
              );
            }
            return <AssistantBubble key={i} text={part.text} usage={usagePart?.data} />;
          }

          if (part.type === 'data-guardrail') {
            return <GuardrailCard key={i} data={part.data as GuardrailData} />;
          }

          if (part.type === 'data-quota') {
            const q = part.data as QuotaExceededData;
            return (
              <div key={i} className="px-4 py-3 rounded-2xl rounded-bl-sm bg-orange-50 border border-orange-200 text-sm text-orange-800 space-y-1">
                <p className="font-semibold">Daily limit reached</p>
                <p className="text-orange-700 text-xs">
                  You&apos;ve used {q.tokensUsed.toLocaleString()} of {q.limit.toLocaleString()} tokens today.
                  Your quota resets at midnight UTC.
                </p>
              </div>
            );
          }

          // data-usage is consumed above; skip rendering it as a separate element.
          if (part.type === 'data-usage') return null;

          if (isToolUIPart(part)) {
            return <div key={i}><ToolOutput part={part} /></div>;
          }

          return null;
        })}
      </div>
    </div>
  );
}
