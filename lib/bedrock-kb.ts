// Server-only: Bedrock Knowledge Base retrieval via the Retrieve API.
// Uses Retrieve (not RetrieveAndGenerate) so streaming, guardrails and
// model-sampling settings all stay under the app's control.

import {
  BedrockAgentRuntimeClient,
  RetrieveCommand,
} from '@aws-sdk/client-bedrock-agent-runtime';
import { awsRegion, awsCredentials } from './aws';
import type { KBChunk } from './bedrock-kb-types';

const client = new BedrockAgentRuntimeClient({
  region: awsRegion,
  credentials: awsCredentials,
});

export async function retrieveChunks(query: string): Promise<KBChunk[]> {
  const kbId = process.env.KNOWLEDGE_BASE_ID;
  if (!kbId) throw new Error('KNOWLEDGE_BASE_ID is not set');

  const res = await client.send(
    new RetrieveCommand({
      knowledgeBaseId: kbId,
      retrievalQuery: { text: query },
      retrievalConfiguration: {
        vectorSearchConfiguration: { numberOfResults: 5 },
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
