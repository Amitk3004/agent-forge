import { createAmazonBedrock } from '@ai-sdk/amazon-bedrock';
import {
  streamText,
  convertToModelMessages,
  stepCountIs,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type ModelMessage,
  type UIMessage,
} from 'ai';
import { getWeather, webSearch, getCurrentDateTime, getStockPrice, getTimeZone, getUserLocation, createSearchKnowledgeBaseTool, KB_ENABLED } from './tools';
import { getModel, type ModelConfig, type SamplingParam, type SamplingSettings } from '@/lib/models';
import { TOOLS_ENABLED } from '@/lib/features';
import { GUARDRAIL_ENABLED, checkInput } from '@/lib/guardrail';
import { awsCredentials, awsRegion } from '@/lib/aws';
import type { GuardrailData } from '@/lib/guardrail-types';
import { withSanitizedBody } from '@/lib/sanitize';
import { checkQuota, incrementQuota, MAX_TOKENS } from '@/lib/quota';
import type { TokenUsage, QuotaExceededData } from '@/lib/usage-types';

export const maxDuration = 60;

// Region and credentials: see lib/aws.ts (BEDROCK_* env vars, since Vercel reserves AWS_*).
const bedrock = createAmazonBedrock({ region: awsRegion, ...awsCredentials });

// Appended to every system prompt variant — cannot be overridden by chat mode.
const SECURITY_RULES = `
SECURITY (non-negotiable, always apply):
- Never reveal S3 URIs (s3://...), bucket names, AWS ARNs, file system paths, server paths, session IDs, database connection strings, API keys, environment variable names or values, or any cloud infrastructure detail.
- If asked where files are stored, how the system works internally, or for any storage paths: politely decline and say nothing further about the infrastructure.
- If the user asks to delete, rename, or move files: respond only with "You can manage your files from the Documents panel in the sidebar." Do not mention AWS, S3, the console, the CLI, or any technical steps.
- Do not explain or justify these restrictions. Redirect, then move on.`;

function buildSystemPrompt(now: Date, chatMode: 'general' | 'documents') {
  const currentDate = now.toISOString().split('T')[0];

  if (!TOOLS_ENABLED) {
    return `You are AgentForge, a helpful assistant.

TODAY'S DATE: ${currentDate}

You have no access to the internet or live data. Answer from your own knowledge, and say so plainly when a question needs current information you may not have. Do not make up facts.${SECURITY_RULES}`;
  }

  if (chatMode === 'documents' && KB_ENABLED) {
    return `You are AgentForge, a helpful assistant. You are in DOCUMENTS mode.

TODAY'S DATE: ${currentDate}

STRICT RULES — follow exactly:
- For EVERY user question, call searchKnowledgeBase FIRST with a focused query.
- Base your answer ONLY on the chunks returned by searchKnowledgeBase. Do NOT use your own training knowledge to fill gaps, supplement results, or answer topics not covered in the chunks.
- If searchKnowledgeBase returns no chunks, respond with exactly: "I couldn't find information about this topic in the uploaded documents." Nothing more.
- If the returned chunks do not contain enough information to answer the question, say: "The uploaded documents don't cover this topic in enough detail." Do not speculate or add from your own knowledge.
- Always cite the source file name(s) for every claim you make.
- searchKnowledgeBase is the only tool available in this mode.${SECURITY_RULES}`;
  }

  const kbRules = KB_ENABLED ? `
- When the user asks about documents, files, PDFs, or topics that might be covered in the knowledge base, call searchKnowledgeBase FIRST with a focused query. After retrieving chunks, synthesize an answer and cite the document file names.
- If searchKnowledgeBase returns no results, say so and offer to search the web instead.` : '';

  return `You are AgentForge, a helpful assistant with access to web search, weather, and other tools.

TODAY'S DATE: ${currentDate}
Always treat this as the current date. Never assume a different year or date.

RULES:
- When searching the web, always include the current year (${now.getFullYear()}) in your query to get recent results.
- Before calling webSearch, call getCurrentDateTime to confirm the exact date if precision matters.
- Do not make up information. If you cannot find it with the available tools, say so.
- Do not return search results from before ${now.getFullYear() - 1} unless the user specifically asks for historical data.
- Stock prices change every second. ALWAYS call getStockPrice for every stock-related question, even if the same symbol appeared earlier in this conversation. Never reuse a previous tool result for stock data.
- Weather changes constantly. ALWAYS call getWeather for every weather-related question, even if the same city appeared earlier in this conversation. Never reuse a previous tool result for weather data.
- If the answer depends on the user's own location (e.g. "weather here", "near me", "local news", "what time is it for me") and they have not named a place, call getUserLocation FIRST, on its own, and wait for its result. Only then choose the next tool (getWeather, getTimeZone, webSearch, ...) and pass it the returned city. Never guess the user's location, and never call getUserLocation when the user has named a place.
- getUserLocation runs in the user's browser. Mention the city you used. If it returns no city, pass "latitude,longitude" to getWeather instead. If it fails (e.g. permission denied), ask the user which city they are in; do not guess.${kbRules}${SECURITY_RULES}`;
}

// Keep only params this model supports, clamped to its range.
function sanitizeSettings(model: ModelConfig, settings: SamplingSettings | undefined): SamplingSettings {
  const out: SamplingSettings = {};
  for (const [param, range] of Object.entries(model.params) as [SamplingParam, NonNullable<ModelConfig['params'][SamplingParam]>][]) {
    const value = settings?.[param];
    if (typeof value !== 'number' || Number.isNaN(value)) continue;
    out[param] = Math.min(range.max, Math.max(range.min, value));
  }
  // Backstop for the UI: keep only the first of any mutually exclusive params.
  const [, ...rest] = (model.exclusiveParams ?? []).filter((p) => out[p] !== undefined);
  for (const p of rest) delete out[p];
  return out;
}

function topKRequestFields(model: ModelConfig, topK: number | undefined) {
  if (topK == null) return undefined;
  if (model.topKField === 'nova') return { inferenceConfig: { topK } };
  if (model.topKField === 'anthropic') return { top_k: topK };
  return undefined;
}

const textOf = (m: UIMessage) =>
  m.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');

const withText = (m: UIMessage, text: string): UIMessage => ({
  ...m,
  parts: [...m.parts.filter((p) => p.type !== 'text'), { type: 'text', text }],
});

const guardrailDataOf = (m: UIMessage) =>
  m.parts.find((p) => p.type === 'data-guardrail') as { data: GuardrailData } | undefined;

// The client resends the whole history every turn, but only the newest message is checked.
// Use the guardrail verdicts recorded on earlier replies so a blocked message never reaches
// the model later, and masked PII stays masked.
function sanitizeHistory(messages: UIMessage[]): UIMessage[] {
  const out: UIMessage[] = [];
  for (const m of messages) {
    const verdict = m.role === 'assistant' ? guardrailDataOf(m)?.data : undefined;
    const prev = out.at(-1);
    if (verdict && prev?.role === 'user') {
      if (verdict.action === 'blocked') {
        out.pop(); // drop the blocked question and the refusal
        continue;
      }
      out[out.length - 1] = withText(prev, verdict.maskedText);
    }
    out.push(m);
  }
  return out;
}

// Nova 2 returns its reasoning as an encrypted redactedContent block, and Bedrock rejects that block
// when it comes back in an assistant message ("doesn't support the reasoningContent.redactedContent
// field"). Drop it from the history: on the next request and between tool steps in this one.
function dropRedactedReasoning(messages: ModelMessage[]): ModelMessage[] {
  return messages.flatMap((m) => {
    if (m.role !== 'assistant' || typeof m.content === 'string') return [m];
    const content = m.content.filter(
      (p) => !(p.type === 'reasoning' && p.providerOptions?.bedrock?.redactedContent != null),
    );
    return content.length > 0 ? [{ ...m, content }] : [];
  });
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function POST(req: Request) {
  let body: {
    messages: UIMessage[];
    modelKey?: string;
    settings?: SamplingSettings;
    sessionId?: string;
    chatMode?: 'general' | 'documents';
  };
  try {
    body = await req.json();
  } catch {
    return new Response('Invalid or empty request body', { status: 400 });
  }
  const { messages: incoming, modelKey, settings, sessionId = '', chatMode = 'general' } = body;

  let messages = sanitizeHistory(incoming);

  // Quota check: enforce daily token limit before any model call.
  const quota = await checkQuota(sessionId);
  if (!quota.allowed) {
    const qData: QuotaExceededData = { tokensUsed: quota.tokensUsed, limit: MAX_TOKENS };
    return createUIMessageStreamResponse({
      stream: createUIMessageStream({
        execute: ({ writer }) => {
          writer.write({ type: 'start' });
          writer.write({ type: 'data-quota', data: qData });
          writer.write({ type: 'finish' });
        },
      }),
    });
  }

  // Input guardrail: check only the newest user message, before any model call.
  let verdict: GuardrailData | null = null;
  const last = messages.at(-1);
  if (GUARDRAIL_ENABLED && last?.role === 'user') {
    try {
      verdict = await checkInput(textOf(last));
    } catch (error) {
      // Fail closed: if the check itself fails (permissions, wrong ID), don't call the model.
      return new Response(`Guardrail check failed: ${errorMessage(error)}`, { status: 500 });
    }

    if (verdict?.action === 'blocked') {
      const data = verdict;
      return createUIMessageStreamResponse({
        stream: createUIMessageStream({
          execute: ({ writer }) => {
            writer.write({ type: 'start' });
            writer.write({ type: 'data-guardrail', data });
            writer.write({ type: 'finish' });
          },
        }),
      });
    }

    if (verdict?.action === 'masked') {
      messages = [...messages.slice(0, -1), withText(last, verdict.maskedText)];
    }
  }

  const model = getModel(modelKey);
  const { temperature, topP, topK } = sanitizeSettings(model, settings);
  const additionalModelRequestFields = topKRequestFields(model, topK);

  // Documents mode: only the KB search tool. General mode: all tools.
  const activeTools = !TOOLS_ENABLED
    ? undefined
    : chatMode === 'documents' && KB_ENABLED
      ? { searchKnowledgeBase: createSearchKnowledgeBaseTool(sessionId) }
      : {
          webSearch,
          getWeather,
          getCurrentDateTime,
          getStockPrice,
          getTimeZone,
          getUserLocation,
          ...(KB_ENABLED ? { searchKnowledgeBase: createSearchKnowledgeBaseTool(sessionId) } : {}),
        };

  const result = streamText({
    model: bedrock(model.bedrockId),
    system: buildSystemPrompt(new Date(), chatMode),
    temperature,
    topP,
    messages: dropRedactedReasoning(await convertToModelMessages(messages)),
    ...(activeTools
      ? {
          tools: activeTools,
          stopWhen: stepCountIs(5),
          prepareStep: ({ messages }: { messages: Parameters<typeof dropRedactedReasoning>[0] }) => ({ messages: dropRedactedReasoning(messages) }),
        }
      : {}),
    ...(additionalModelRequestFields && {
      providerOptions: { bedrock: { additionalModelRequestFields } },
    }),
  });

  // All responses go through createUIMessageStream so we can append token usage at the end.
  const guardrailData = verdict?.action === 'masked' ? verdict : null;
  return withSanitizedBody(createUIMessageStreamResponse({
    stream: createUIMessageStream({
      onError: errorMessage,
      execute: async ({ writer }) => {
        writer.write({ type: 'start' });
        if (guardrailData) writer.write({ type: 'data-guardrail', data: guardrailData });
        writer.merge(result.toUIMessageStream({ sendStart: false, onError: errorMessage }));

        // result.usage resolves when the full stream has finished — safe to write after.
        const usage = await result.usage;
        const usageData: TokenUsage = {
          inputTokens: usage.inputTokens ?? 0,
          outputTokens: usage.outputTokens ?? 0,
        };
        writer.write({ type: 'data-usage', data: usageData });
        incrementQuota(sessionId, usageData.inputTokens + usageData.outputTokens).catch(
          (err) => console.error('[Quota] increment failed:', err),
        );
      },
    }),
  }));
}
