# AgentForge — project guide for Claude sessions

Read this whole file before changing anything. It records decisions already agreed with the owner (Amit Kapoor); don't re-open them unless asked. Feature status lives in `ROADMAP.md`, setup in `README.md`.

## What this project is

A streaming AI chat app that should answer any user query: general questions from the model's own knowledge, current information via web search and live-data tools, and (next) questions about private documents via RAG.

- **Stack:** Next.js **14.2.3** (App Router) on **Vercel**, Vercel AI SDK v6 (`ai`, `@ai-sdk/react`), model inference on **Amazon Bedrock** via `@ai-sdk/amazon-bedrock`, input safety via **Amazon Bedrock Guardrails** (`@aws-sdk/client-bedrock-runtime`), Tailwind CSS v3, `lucide-react` icons, Zod.
- **No separate backend.** `app/api/chat/route.ts` (a Vercel function) is the server. Don't introduce FastAPI or another service unless the owner asks; AWS managed services cover the heavy lifting.
- The installed Next.js is plain 14.2.3. There is no `node_modules/next/dist/docs/`; ignore any template note claiming otherwise.

## Working agreements

- **Go step by step.** The owner sets scope one step at a time. Build only the step asked for, then stop and report. Ask before starting the next roadmap item.
- **Don't delete features to disable them.** Use a flag (e.g. `TOOLS_ENABLED` in `lib/features.ts`) or comment the entry out (e.g. the Claude Haiku entry in `lib/models.ts`).
- **Real AWS calls cost money.** Keep live test calls few and small, and say when you made them.
- **Update docs when a feature lands:** `ROADMAP.md` (move to ✅ Implemented) and `README.md` (features, env vars, structure).
- **Prefer AWS-native options** that fit the stack (Guardrails, Knowledge Bases, Bedrock prompt caching) before third-party ones.

## Architecture and code conventions

Request flow in `app/api/chat/route.ts`:
1. `sanitizeHistory`: drops earlier guardrail-blocked turns and re-applies masked text, using the `data-guardrail` verdicts stored on earlier replies.
2. `checkInput` (`lib/guardrail.ts`): runs `ApplyGuardrail` on the **newest user message only**. Blocked → stream a `data-guardrail` part and stop (no model call). PII masked → swap in the masked text. **Fails closed:** if the check errors, return 500 and don't call the model. Skipped if `BEDROCK_GUARDRAIL_ID`/`_VERSION` are unset.
3. `streamText` on Bedrock with the chosen model, sampling settings and (if `TOOLS_ENABLED`) tools, `stopWhen: stepCountIs(5)`. Errors are passed through `onError` so the real Bedrock message shows in the chat.

Key files:
| File | Role |
|---|---|
| `lib/models.ts` | Model allowlist: `key`, `label`, `bedrockId`, `topKField`, `exclusiveParams`, per-param ranges. The client sends only `modelKey`; the server resolves it. |
| `lib/aws.ts` | Shared region and credentials for every AWS client. All AWS clients must use it. |
| `lib/guardrail.ts` / `lib/guardrail-types.ts` | Guardrail call (server only) / verdict types shared with the UI (no AWS imports). |
| `lib/features.ts` | `TOOLS_ENABLED` flag (currently `true`). |
| `app/api/chat/tools.ts` | Tool definitions (description, Zod `inputSchema`, `execute`). |
| `app/components/ToolOutput.tsx` | Dispatcher: tool name → card component. |
| `app/components/SettingsPanel.tsx` | Model dropdown and sampling sliders. |

Rules:
- **Sampling params:** a param that's switched off is not sent at all (the model uses its default). Top K is never sent in the standard `inferenceConfig`; it goes in `providerOptions.bedrock.additionalModelRequestFields` in the model family's shape (Nova: `{ inferenceConfig: { topK } }`, Anthropic: `{ top_k }`). Params a model refuses together go in `exclusiveParams` and are enforced in the UI and on the server.
- **Model notes:** Claude Sonnet 5 / Opus 5 reject temperature, top P and top K. Claude Haiku 4.5 rejects temperature and top P together. OpenAI GPT models on Bedrock are not enabled on this account. Use cross-region profile IDs (`global.` / `apac.`) when a plain model ID fails with "on-demand throughput isn't supported".
- **Server-to-UI extras** (verdicts, citations) go as typed `data-*` UI message parts, rendered in `MessageBubble.tsx`. Keep the types in a `lib/*-types.ts` file the client can import without pulling in AWS SDKs.
- **UI:** Tailwind utility classes, `lucide-react` icons, one card component per tool result. Hover actions sit below the message and fade in on hover. Chat and settings persist in `localStorage`; wrap storage access in try/catch.
- **Planned RAG design (agreed):** a `searchKnowledgeBase` tool calling the Knowledge Base **`Retrieve`** API (not `RetrieveAndGenerate`), so the chosen model, sampling settings, streaming and guardrails still apply. Steps: retrieval tool and routing prompt → `DocSourcesCard` citations → guardrail contextual grounding → document upload/ingestion.

## Infrastructure

| Item | Value |
|---|---|
| AWS region | `ap-south-1` (Mumbai) for Bedrock, the guardrail and the Knowledge Base |
| Default model | Amazon Nova 2 Lite, `global.amazon.nova-2-lite-v1:0` |
| Optional model | Claude Haiku 4.5, `global.anthropic.claude-haiku-4-5-20251001-v1:0` (entry commented out in `lib/models.ts`) |
| Guardrail | ID and version in env vars; version `1` in use. Prompt-attack strength **High** also blocks harmless meta-prompts (they score MEDIUM confidence), so **Low** is the recommended setting. |
| Knowledge Base | Created in AWS by the owner; ID not yet wired into the app (ask for it when RAG starts). Needs `bedrock:Retrieve`. |
| IAM | Dedicated IAM user with `bedrock:InvokeModel`, `bedrock:InvokeModelWithResponseStream`, `bedrock:ApplyGuardrail` (`Resource: "*"` for now) |
| Hosting | Vercel. Functions pinned to `bom1` (Mumbai) in `vercel.json`. Production branch `main`. |
| Repo | `github.com/Amitk3004/agent-forge` |
| Tool APIs | Tavily (web search), WeatherAPI.com, Alpha Vantage (stocks; free tier 25 req/day) |

**Environment variables** (`.env.local` locally, Vercel project settings in production; `.env.example` lists them):
- `BEDROCK_REGION`, `BEDROCK_ACCESS_KEY_ID`, `BEDROCK_SECRET_ACCESS_KEY`
- `BEDROCK_GUARDRAIL_ID`, `BEDROCK_GUARDRAIL_VERSION`
- `TAVILY_API_KEY`, `WEATHER_API_KEY`, `ALPHA_VANTAGE_API_KEY`

**Never read `AWS_REGION` or use the `AWS_*` credential names in code.** Vercel reserves `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN`, and on Vercel `AWS_REGION` is Vercel's own region. Always go through `lib/aws.ts`. Never print secret values; list variable names only (e.g. `grep -o '^[A-Z_]*=' .env.local`).

**Open before a public launch** (see ROADMAP → Deployment): rate limiting on `/api/chat`, Vercel OIDC → IAM role instead of access keys, least-privilege IAM ARNs.

## Verifying changes

- **Never run `npm run build` while the owner's `npm run dev` is running** (check with `ps aux | grep "next dev"`). Both write `.next/`; a build breaks the dev server's CSS/JS on reload. If it happens: stop dev, `rm -rf .next`, `npm run dev`.
- Type check with `npx tsc --noEmit`. Errors under `.next/types/` for routes that no longer exist are stale and can be ignored.
- Check the exact request sent to Bedrock without spending money: call the provider with a stub `fetch` that prints the request body (see the `verify-change` skill).
- End-to-end: use the owner's dev server on port 3000 if it's running. Otherwise start a temporary `npx next dev -p 3100`, test with `curl`, then stop it (kill the process listening on 3100).

## Git workflow

- **Commit or push only when the owner asks.** Opening a PR also needs a request.
- **Branch from `main`** with one branch per feature: `feature/<short-name>` (e.g. `feature/rag-retrieve`). `main` is the Vercel production branch, so never commit to it directly.
- **Stage explicit paths** (`git add <files>`), never `git add .` or `-A`. Before committing, run `git diff --cached --name-only` and abort if it lists `.env.local`, any `.env*` file with real values, or anything under `.claude/` other than `.claude/skills/`.
- **Never commit** `.env.local` or `.claude/settings.local.json` (both gitignored).
- **Commit messages:** a conventional prefix (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`), a short subject line, and a bullet body explaining what changed and why. End with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  ```
- **Push** with `git push origin <branch>`.
- **Pull requests:** the GitHub CLI (`gh`) isn't installed. Give the owner a compare link (`https://github.com/Amitk3004/agent-forge/compare/main...<branch>?expand=1`) plus a ready-to-paste title and description: summary, changes, setup required (env vars, IAM), testing. End the description with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

## Saving progress to memory

Claude Code's memory for this project is at `~/.claude/projects/-Users-amikapoo-genai-vercel-my-ai-dashboard/memory/` (index: `MEMORY.md`). It's per machine and complements this file.

- **At the end of every completed step** (a feature landed, an infra change, a decision made), update the `project-progress` memory: what was done (with the date), what's next, open questions, and anything not yet committed or pushed. Update that one file rather than adding new ones.
- Save corrections and preferences the owner gives as `feedback` memories, and AWS/Vercel facts (IDs, settings, console findings; never secrets) as `project` or `reference` memories.
- **Promote lasting rules into this file**, and keep `ROADMAP.md` as the source of truth for feature status. Memory is for session continuity, not a second roadmap.
- At the start of a session, read `project-progress` and check it against `git log` and `ROADMAP.md` before acting.

## Project skills

In `.claude/skills/`:
- `add-bedrock-model`: add a model to the dropdown correctly.
- `add-chat-tool`: add a tool with its card, status label and prompt chip.
- `verify-change`: check a change without breaking the dev server or spending much.
