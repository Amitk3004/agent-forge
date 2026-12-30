// Shared types for token usage and quota enforcement.
// No AWS SDK imports — safe to use in both server and client code.

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
};

export type QuotaExceededData = {
  tokensUsed: number;
  limit: number;
};
