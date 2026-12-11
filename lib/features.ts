// Turns all tool calling on or off without deleting code.
// When false, the tool code in app/api/chat/tools.ts and the cards in app/components stay in place,
// the route uses a no-tools system prompt, and only general suggested prompts are shown.
export const TOOLS_ENABLED: boolean = true;
