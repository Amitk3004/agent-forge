---
name: add-chat-tool
description: Add a new tool the AgentForge chat model can call (e.g. currency converter, calculator, searchKnowledgeBase), wired end to end — definition, registration, UI card, status label, suggested prompt and docs. Use when the owner asks for a new tool or a new kind of tool result card.
---

# Add a chat tool

Tools only run when `TOOLS_ENABLED` is `true` in `lib/features.ts`.

## 1. Define it in `app/api/chat/tools.ts`
```ts
export const getExchangeRate = {
  description: 'When to use this tool, in plain words; the model routes on this text.',
  inputSchema: z.object({ from: z.string().describe('ISO code, e.g. USD'), to: z.string() }),
  execute: async ({ from, to }: { from: string; to: string }) => {
    // call the API; throw Error with a readable message on failure
    return { from, to, rate: 83.1 };   // small, typed, card-friendly object
  },
};
```
- Read API keys from `process.env.<NAME>` and throw a clear error if one is missing. Add the name to `.env.example` and to the README env section.
- AWS tools (e.g. Knowledge Base `Retrieve`) must create their client with `awsRegion` / `awsCredentials` from `lib/aws.ts`. Never read `AWS_REGION`.
- Keep returned objects small; they're sent back to the model on every later turn.

## 2. Register it in `app/api/chat/route.ts`
- Import it and add it to the `tools: { ... }` object.
- If routing needs guidance, add a rule to the system prompt's `RULES:` block in `buildSystemPrompt`.

## 3. Show it in the UI
- Card: `app/components/<Name>Card.tsx` exporting the component and its `<Name>Output` type. Use Tailwind and `lucide-react`, styled like the existing cards.
- Dispatcher: add a `case` in `app/components/ToolOutput.tsx`. Return `null` for context-only tools.
- Status label: add an entry to `TOOL_LABELS` in `app/components/StatusIndicator.tsx` ("Converting currency").
- Prompt chip: add an example to `TOOL_PROMPTS` in `app/components/SuggestedPrompts.tsx`.

## 4. Verify
- `npx tsc --noEmit`, then one end-to-end request (see `verify-change`). Confirm the tool is called and the card data is in the stream.
- Nova may skip tools or malform calls at higher temperature; temperature 0 is the recommended setting for tool use.

## 5. Docs
Add the tool to the Tools table and features in `README.md`, and move its item to ✅ Implemented in `ROADMAP.md`.
