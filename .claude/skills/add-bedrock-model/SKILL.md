---
name: add-bedrock-model
description: Add, replace or re-enable an Amazon Bedrock model in AgentForge's model dropdown (lib/models.ts) with the right ID, sampling ranges, top-K field and parameter restrictions. Use when the owner asks to add or switch a model (Nova, Claude, Llama, etc.).
---

# Add a Bedrock model

The dropdown, the sampling sliders and server-side validation are all driven by `MODELS` in `lib/models.ts`. Adding a model means adding one entry; no UI or route changes are needed.

## 1. Get the exact model ID from the owner
- Ask for the ID as shown in the Bedrock console (region `ap-south-1`). Don't guess IDs.
- Prefer the cross-region inference profile (`global.` or `apac.` prefix). A plain ID like `amazon.nova-2-lite-v1:0` can fail with "on-demand throughput isn't supported".
- Remind the owner that model access must be enabled in the console. Anthropic models need a one-time use-case form; third-party models may need a subscription.

## 2. Add the entry

```ts
{
  key: 'claude-haiku-4.5',              // stable id sent by the client; kebab-case
  label: 'Claude Haiku 4.5',            // dropdown text
  bedrockId: 'global.anthropic.claude-haiku-4-5-20251001-v1:0',
  topKField: 'anthropic',               // 'nova' | 'anthropic' | null (no top K)
  exclusiveParams: ['temperature', 'topP'], // only if the model rejects them together
  params: {                             // omit a param the model doesn't support
    temperature: { min: 0, max: 1, step: 0.05, default: 1 },
    topP: { min: 0, max: 1, step: 0.05, default: 0.99 },
    topK: { min: 1, max: 500, step: 1, default: 50 },
  },
},
```

Known model quirks:
| Family | topKField | Notes |
|---|---|---|
| Amazon Nova | `nova` | temperature 0–1, top P 0–1, top K 1–128 |
| Claude Haiku 4.5 | `anthropic` | temperature and top P are mutually exclusive → `exclusiveParams` |
| Claude Sonnet 5 / Opus 5 | `null` | reject temperature, top P and top K → `params: {}` |
| OpenAI GPT on Bedrock | `null` | no top K; GPT-5 family may reject temperature/top P; not enabled on this account |

If a family needs a new top-K shape, extend `topKField` and `topKRequestFields()` in `app/api/chat/route.ts`.

## 3. Verify
1. `npx tsc --noEmit`
2. Check the request shape with the stub-fetch check in the `verify-change` skill (no cost). Expect temperature/top P in `inferenceConfig` and top K in `additionalModelRequestFields`.
3. Ask the owner to send one message with the new model, or make one small live call yourself and say so.

## 4. Finish
- Update the model rows in `README.md` (Tech Stack) and `ROADMAP.md` if the model set changed.
- To disable a model, comment the entry out instead of deleting it.
