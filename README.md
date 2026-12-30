# AgentForge - AI Chat

A streaming AI chat app built with **Next.js 14**, the **Vercel AI SDK v6**, and **Amazon Bedrock**. Model inference runs on Bedrock (Amazon Nova 2 Lite by default, with a switchable model list), every user message is screened by **Amazon Bedrock Guardrails** before it reaches the model, and the model can call tools — web search, live weather, stock prices, timezones, the user's location — and query a **Bedrock Knowledge Base** (RAG over your own documents) with each result rendered as a dedicated UI card.

---

## Features

### Model inference on Amazon Bedrock
- **Bedrock via the AI SDK** — `@ai-sdk/amazon-bedrock` calls the Bedrock Converse API; the rest of the app (`streamText`, `useChat`, tool calling) is provider-agnostic
- **Model switcher** — pick a model from a dropdown; the server only accepts keys from an allowlist in `lib/models.ts`, never raw model IDs
- **Sampling controls** — temperature, top P and top K sliders per model. Each can be switched off so the model's own default is used. Ranges and model quirks are defined per model (e.g. top K is sent in each model family's own request field; Claude Haiku 4.5 accepts temperature *or* top P, not both)
- **Conversation memory** — Bedrock is stateless; the full chat history is sent each turn and persisted in `localStorage`
- **Readable errors** — Bedrock errors (unsupported parameter, missing model access) are surfaced in the chat instead of a generic failure

### Input guardrails (Amazon Bedrock Guardrails)
- **Checked before the model runs** — the newest user message is sent to the `ApplyGuardrail` API; a blocked request never calls the model, so no model tokens are spent
- **Prompt-attack, content, topic, word and PII policies** — whatever is configured on the guardrail in the AWS console applies
- **Blocked vs. masked** — a blocked message gets a red "Blocked by guardrail" card naming the policy that fired; PII set to *Mask* is replaced with the anonymised text before the model sees it, with an amber notice
- **History-safe** — only the newest message is checked, and each reply records the verdict, so on later turns blocked messages are dropped from the history and masked text stays masked
- **Fails closed** — if the guardrail check itself fails (wrong ID, missing IAM permission), the model is not called

### Tool calling
- **Multi-step tools** — the model decides when to call tools, executes them server-side, and continues with a grounded answer (up to 5 steps)
- **Feature flag** — `lib/features.ts` turns all tools on or off without removing any code
- **Date-aware context** — today's date is injected into the system prompt; `getCurrentDateTime` is LLM-only context, never shown in the UI
- **Location-aware answers** — for "near me" / "weather here" questions the model calls `getUserLocation` first, on its own, then passes the returned city to the next tool
- **Client-side tools** — `getUserLocation` has no server `execute`: the browser runs it (`onToolCall` in `page.tsx`), returns the result with `addToolOutput`, and `useChat` resubmits automatically so the agent loop continues
- **Live status indicator** — shows which tool is running ("Searching the web…") instead of a generic spinner

### Chat experience
- **Streaming responses** with a Stop button that aborts generation
- **Rich Markdown** — headings, lists, code blocks, tables, blockquotes
- **Copy on hover** — Copy button appears under any message on hover, with a "Copied" confirmation
- **Suggested prompts** — general questions plus live-data prompts when tools are enabled
- **Clear chat** — shown only when there is a conversation
- **Scroll-to-bottom button** when scrolled up

### RAG — Amazon Bedrock Knowledge Base
- **`searchKnowledgeBase` tool** — the model calls the Knowledge Base `Retrieve` API, reads scored chunks as a tool result, then synthesises a grounded answer; streaming, guardrails and sampling settings all stay in force
- **DocSourcesCard** — citation card showing the query, chunk snippets, source file name, and a relevance score badge (green ≥70%, amber ≥40%)
- **Session document upload** — drag-and-drop or file picker; browser GETs a presigned S3 URL and PUTs directly to S3 (bypasses Vercel's 4.5 MB body limit); PDF, DOCX, TXT up to 10 MB
- **Ingestion polling** — after upload the app starts a Knowledge Base ingestion job and polls every 3 s; the sidebar shows uploading → syncing → ready
- **File library** — sidebar panel with My Files / Global tabs; session files are deletable
- **Event-driven ingestion for deletes** — an S3 `ObjectRemoved` event triggers a Lambda that re-runs the ingestion job; the app DELETE handler only removes the S3 object
- **Minimum relevance score** — chunks below 0.40 are dropped before they reach the model
- **Session isolation** — session files carry `{scope:"session",sessionId:"..."}` metadata; global docs carry `{scope:"global"}`; a metadata filter keeps each session's context private

### Chat mode
- **General mode** — full tool access: web search, weather, stocks, timezones, location, knowledge base
- **Documents mode** — only `searchKnowledgeBase` is active; model is physically restricted from using its own training knowledge; prescribed "not found" response when no relevant chunks are found

### Output security
- **Stream sanitizer** (`lib/sanitize.ts`) — wraps every model response and strips S3 URIs, AWS ARNs, bucket names and session paths before bytes leave the server
- **Security rules** in every system prompt variant — model is instructed never to reveal infrastructure details

### Rate limiting — daily token quota
- **Per-session daily limit** — `lib/quota.ts` checks a DynamoDB table before the guardrail runs; sessions that exceed `MAX_TOKENS_PER_DAY` receive an orange "Daily limit reached" card instead of a model response
- **Token usage badges** — input and output token counts (↑ / ↓) shown under every assistant reply, sourced from Bedrock's usage report appended to the stream
- **Fail-open** — if `DYNAMODB_QUOTAS_TABLE` is unset (e.g. local dev) or DynamoDB errors, the quota check passes silently
- **Auto-reset** — the DynamoDB item carries a `ttl` attribute (TTL enabled on the table); the counter resets atomically at midnight UTC without a cron job

### UI cards
- **WeatherCard**, **StockCard**, **TimeZoneCard**, **LocationCard**, **SearchCard** (collapsible, with source badges)
- **GuardrailCard** — blocked / masked verdict with the policies that fired
- **DocSourcesCard** — KB retrieval results with snippet preview and source attribution

### Chat experience (continued)
- **Auto-growing textarea** — expands up to 6 lines, then scrolls; Enter submits, Shift+Enter adds a newline
- **Scroll-on-submit** — when the user scrolls up and submits, the view snaps to the new message and follows the stream

---

## Tools

| Tool | Description | API Required |
|---|---|---|
| `webSearch` | Searches the internet via Tavily for up-to-date information | Tavily API key |
| `getWeather` | Live weather from WeatherAPI.com — feels-like, humidity, wind, UV | WeatherAPI key |
| `getStockPrice` | Live stock quote from Alpha Vantage — price, change %, open/high/low | Alpha Vantage key |
| `getTimeZone` | Local time, date, and UTC offset for a city via Node's `Intl` API | — |
| `getUserLocation` | **Runs in the browser.** Location from `navigator.geolocation.getCurrentPosition()` (asks for permission), turned into city / region / country by BigDataCloud's free reverse geocoder | — |
| `getCurrentDateTime` | Current ISO date/time as LLM context — **never rendered in the UI** | — |
| `searchKnowledgeBase` | Retrieves relevant passages from the Bedrock Knowledge Base (session and global documents). Active in both modes; *only* tool in Documents mode. | Bedrock KB (`KNOWLEDGE_BASE_ID`) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router), hosted on Vercel |
| AI SDK | Vercel AI SDK v6 (`ai`, `@ai-sdk/react`, `@ai-sdk/amazon-bedrock`) |
| Model inference | Amazon Bedrock — Amazon Nova 2 Lite (default), Amazon Ergo 1; Nova 2 Micro/Pro and Claude Haiku 4.5 entries in `lib/models.ts` (commented out) |
| Guardrails | Amazon Bedrock Guardrails via `@aws-sdk/client-bedrock-runtime` (`ApplyGuardrail`) |
| Knowledge Base | Amazon Bedrock Knowledge Base via `@aws-sdk/client-bedrock-agent-runtime` (`RetrieveCommand`); documents in S3 (`@aws-sdk/client-s3`) |
| Web search | Tavily Search API |
| Weather / Stocks | WeatherAPI.com / Alpha Vantage |
| Persistence | Browser `localStorage` for chat + settings; Amazon S3 for documents; Amazon DynamoDB for per-session daily token quota |
| Styling | Tailwind CSS v3 + `@tailwindcss/typography`, `lucide-react` icons |
| Markdown | `react-markdown` + `remark-gfm` |
| Validation | Zod |

---

## Architecture

```
Browser (useChat)
   │  messages + modelKey + sampling settings + sessionId + chatMode
   ▼
POST /api/chat  (Next.js route on Vercel)
   │
   ├─ 1. sanitizeHistory   drop previously blocked turns, keep masked text masked
   │
   ├─ 2. checkQuota        DynamoDB daily token quota check
   │        └─ exceeded → stream a QuotaCard (orange), stop (no model call)
   │
   ├─ 3. ApplyGuardrail    newest user message ──► Bedrock Guardrails
   │        ├─ blocked → stream a GuardrailCard, stop (no model call)
   │        └─ masked  → replace text with anonymised version
   │
   ├─ 4. activeTools       chatMode === 'documents' → KB tool only
   │                        chatMode === 'general'   → all tools
   │
   ├─ 5. streamText        Bedrock Converse ──► Nova 2 Lite / Ergo 1 / …
   │        └─ tool calls  webSearch / weather / stocks / searchKnowledgeBase
   │                        (KB → Bedrock Retrieve API → scored chunks)
   │
   ├─ 6. withSanitizedBody strip S3 URIs, ARNs, session paths from stream
   │        └─ data-usage  token counts appended after stream completes → incrementQuota
   │
   ▼
UI message stream → MessageBubble renders text, tool cards, guardrail/quota cards,
                    DocSourcesCard, TokenBadge (↑ input · ↓ output tokens)
```

No separate backend is needed: the Next.js route handler is the server, and Bedrock and Guardrails are managed AWS services.

---

## Project Structure

```
lib/
├── models.ts                   # Model allowlist: Bedrock IDs, sampling ranges, top-K field
├── features.ts                 # TOOLS_ENABLED flag
├── aws.ts                      # Shared AWS region + credentials (BEDROCK_* env vars)
├── location.ts                 # Browser geolocation + reverse geocoding (client only)
├── guardrail.ts                # ApplyGuardrail call + verdict parsing (server only)
├── guardrail-types.ts          # Verdict types shared by route and UI
├── sanitize.ts                 # Stream sanitizer: strips S3 URIs, ARNs, session paths
├── quota.ts                    # DynamoDB per-session daily token quota (server only)
├── usage-types.ts              # TokenUsage / QuotaExceededData types (server + client safe)
├── bedrock-kb.ts               # Bedrock KB Retrieve API + S3 session-file check (server)
└── bedrock-kb-types.ts         # KBChunk / DocSourceOutput types (server + client safe)
app/
├── page.tsx                    # Chat shell — persistence, model/settings, sessionId, chatMode
├── components/
│   ├── Header.tsx              # Branded header; clear button when chat is non-empty
│   ├── Sidebar.tsx             # Collapsible sidebar: chat mode toggle, file library, settings
│   ├── SettingsPanel.tsx       # Model dropdown + temperature / top P / top K sliders
│   ├── MessageBubble.tsx       # Text, tool and guardrail parts; hover Copy action
│   ├── GuardrailCard.tsx       # Blocked / masked verdict card
│   ├── DocSourcesCard.tsx      # KB retrieval results with source file attribution
│   ├── DocUploadPanel.tsx      # Drag-and-drop upload with upload → syncing → ready states
│   ├── FileLibrary.tsx         # My Files / Global tabs; session file deletion
│   ├── StatusIndicator.tsx     # Live "Thinking / Searching…" indicator
│   ├── ToolOutput.tsx          # Dispatcher: toolName → card component
│   ├── WeatherCard.tsx, StockCard.tsx, TimeZoneCard.tsx, LocationCard.tsx, SearchCard.tsx
│   └── SuggestedPrompts.tsx    # Empty-state prompt chips
└── api/
    ├── chat/
    │   ├── route.ts            # Guardrail check → streamText on Bedrock (chat modes)
    │   └── tools.ts            # Tool definitions (schema + execute)
    ├── upload/route.ts         # GET presigned S3 URL + write metadata sidecar
    ├── ingest/route.ts         # POST start ingestion job; GET poll job status
    └── files/route.ts          # GET list session/global files; DELETE session file from S3
```

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Set up AWS

All in the **same region** (this project uses `ap-south-1`):

1. **Model access** — in the Bedrock console, enable access to Amazon Nova 2 Lite (and Claude Haiku 4.5 if you want it; Anthropic models need a one-time use-case form).
2. **IAM user for local development** — create a dedicated IAM user, create an access key with the *Local code* use case, and attach a policy like:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": [
         "bedrock:InvokeModel",
         "bedrock:InvokeModelWithResponseStream",
         "bedrock:ApplyGuardrail"
       ],
       "Resource": "*"
     }]
   }
   ```

3. **Guardrail** — Bedrock → Guardrails → *Create guardrail*. Recommended starting point:
   - **Prompt attacks: Low.** *High* also blocks harmless prompts like "Repeat this back exactly…", which get a MEDIUM-confidence attack rating.
   - Content filters (hate, insults, sexual, violence, misconduct), optional denied topics, profanity filter, PII *Block* or *Mask*.
   - Create a **version** and note the guardrail **ID** (e.g. `a1b2c3d4e5f6`) and **version** (e.g. `1`; `DRAFT` uses the working draft while tuning).

### 3. Set environment variables

Copy `.env.example` to `.env.local` and fill in:

```env
# Amazon Bedrock — BEDROCK_* names, because Vercel reserves AWS_* (see lib/aws.ts)
BEDROCK_REGION=ap-south-1
BEDROCK_ACCESS_KEY_ID=...
BEDROCK_SECRET_ACCESS_KEY=...

# Bedrock Guardrails (input checks are skipped if either is unset)
BEDROCK_GUARDRAIL_ID=...
BEDROCK_GUARDRAIL_VERSION=1

# Bedrock Knowledge Base (RAG — omit to disable KB features)
KNOWLEDGE_BASE_ID=...
KB_S3_BUCKET_NAME=...          # S3 bucket that feeds the KB
KB_DATA_SOURCE_ID=...          # KB data source ID (for StartIngestionJob)
KB_GLOBAL_PREFIX=global/       # S3 prefix for shared / global documents
KB_METADATA_FILTER=true        # 'true' to scope retrieval by session / global metadata

# Tools
TAVILY_API_KEY=tvly-...
WEATHER_API_KEY=...
ALPHA_VANTAGE_API_KEY=...

# Rate limiting — DynamoDB daily token quota (omit both to disable in local dev)
DYNAMODB_QUOTAS_TABLE=agentforge-quotas
MAX_TOKENS_PER_DAY=20000
```

- **Tavily** — [app.tavily.com](https://app.tavily.com) (free tier)
- **WeatherAPI** — [weatherapi.com](https://www.weatherapi.com) (free tier)
- **Alpha Vantage** — [alphavantage.co](https://www.alphavantage.co/support/#api-key) (free tier: 25 req/day)

IAM permissions needed for the KB and quota features (add to the existing policy):

```json
{
  "Effect": "Allow",
  "Action": [
    "bedrock:Retrieve",
    "bedrock:StartIngestionJob",
    "bedrock:GetIngestionJob",
    "s3:PutObject",
    "s3:GetObject",
    "s3:DeleteObject",
    "s3:ListBucket",
    "dynamodb:GetItem",
    "dynamodb:UpdateItem"
  ],
  "Resource": "*"
}
```

**DynamoDB setup** (one-time, in the AWS console or CLI):
1. Create a table named `agentforge-quotas` (or the value of `DYNAMODB_QUOTAS_TABLE`) in `ap-south-1`.
   - Partition key: `sessionId` (String). No sort key.
2. Enable TTL on the `ttl` attribute — DynamoDB will auto-delete rows after their TTL timestamp passes.

The app handles day resets atomically; no cron job is needed.

### 4. Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Restart the dev server after changing `.env.local`.

---

## Deploying to Vercel

1. Import the repo in Vercel (framework: Next.js, detected automatically).
2. Add the same variables under **Settings → Environment Variables**. Use the `BEDROCK_*` names — `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` are reserved by Vercel, and `AWS_REGION` there points at Vercel's own region. Use a dedicated IAM user for production and a numbered guardrail version.
3. Functions run in Mumbai (`bom1`, set in `vercel.json`) to sit next to Bedrock in `ap-south-1`.
4. Before sharing the URL, add rate limiting or access protection — `/api/chat` spends Bedrock and tool-API credits on every call.

---

## Adding a Model

Add an entry to `MODELS` in `lib/models.ts` — it appears in the dropdown automatically:

```ts
{
  key: 'claude-haiku-4.5',
  label: 'Claude Haiku 4.5',
  bedrockId: 'global.anthropic.claude-haiku-4-5-20251001-v1:0', // copy from the Bedrock console
  topKField: 'anthropic',                   // 'nova' | 'anthropic' | null
  exclusiveParams: ['temperature', 'topP'], // params the model refuses together
  params: {
    temperature: { min: 0, max: 1, step: 0.05, default: 1 },
    topP: { min: 0, max: 1, step: 0.05, default: 0.99 },
    topK: { min: 1, max: 500, step: 1, default: 50 },
  },
},
```

Use the cross-region inference profile ID (`global.` / `apac.` prefix) from the Bedrock console if the plain model ID fails with *"on-demand throughput isn't supported"*.

---

## Adding a Tool

1. Define it in `app/api/chat/tools.ts` (description, Zod `inputSchema`, `execute`).
2. Register it in the `tools` object in `app/api/chat/route.ts`.
3. Create a card in `app/components/` and add a `case` in `ToolOutput.tsx`.

Return `null` from its `ToolOutput.tsx` case for context-only tools (like `getCurrentDateTime`) — the result still reaches the model.
