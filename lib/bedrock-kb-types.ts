// Shared types for Bedrock Knowledge Base retrieval results.
// No AWS SDK imports — safe to use in both server and client code.

export type KBChunk = {
  text: string;
  score: number;
  source: {
    fileName: string;
    uri: string;
  };
};

export type DocSourceOutput = {
  query: string;
  chunks: KBChunk[];
};
