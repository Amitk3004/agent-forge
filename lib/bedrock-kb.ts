// Server-only: Bedrock Knowledge Base retrieval via the Retrieve API.
// Uses Retrieve (not RetrieveAndGenerate) so streaming, guardrails and
// model-sampling settings all stay under the app's control.

import {
  BedrockAgentRuntimeClient,
  RetrieveCommand,
  type RetrievalFilter,
} from '@aws-sdk/client-bedrock-agent-runtime';
import { awsRegion, awsCredentials } from './aws';
import type { KBChunk } from './bedrock-kb-types';

const client = new BedrockAgentRuntimeClient({
  region: awsRegion,
  credentials: awsCredentials,
});

// When sessionId is provided, return global docs + this session's docs.
// Global docs need a sidecar file at <key>.metadata.json with { metadataAttributes: { scope: "global" } }.
// Session docs need { metadataAttributes: { scope: "session", sessionId: "<id>" } }.
function buildFilter(sessionId: string): RetrievalFilter {
  return {
    orAll: [
      { equals: { key: 'scope', value: 'global' } },
      {
        andAll: [
          { equals: { key: 'scope', value: 'session' } },
          { equals: { key: 'sessionId', value: sessionId } },
        ],
      },
    ],
  };
}

export async function retrieveChunks(query: string, sessionId?: string): Promise<KBChunk[]> {
  const kbId = process.env.KNOWLEDGE_BASE_ID;
  if (!kbId) throw new Error('KNOWLEDGE_BASE_ID is not set');

  const filter = sessionId ? buildFilter(sessionId) : undefined;

  const res = await client.send(
    new RetrieveCommand({
      knowledgeBaseId: kbId,
      retrievalQuery: { text: query },
      retrievalConfiguration: {
        vectorSearchConfiguration: {
          numberOfResults: 5,
          ...(filter ? { filter } : {}),
        },
      },
    }),
  );

  return (res.retrievalResults ?? []).map((r) => ({
    text: r.content?.text ?? '',
    score: r.score ?? 0,
    source: {
      fileName: r.location?.s3Location?.uri?.split('/').pop() ?? 'unknown',
      uri: r.location?.s3Location?.uri ?? '',
    },
  }));
}
