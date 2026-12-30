// Server-only: Bedrock Knowledge Base retrieval via the Retrieve API.
// Uses Retrieve (not RetrieveAndGenerate) so streaming, guardrails and
// model-sampling settings all stay under the app's control.

import {
  BedrockAgentRuntimeClient,
  RetrieveCommand,
  type RetrievalFilter,
} from '@aws-sdk/client-bedrock-agent-runtime';
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { awsRegion, awsCredentials } from './aws';
import type { KBChunk } from './bedrock-kb-types';

const client = new BedrockAgentRuntimeClient({
  region: awsRegion,
  credentials: awsCredentials,
});

const s3 = new S3Client({ region: awsRegion, credentials: awsCredentials });

// Bedrock orAll quirk: if the session branch matches zero indexed documents, the entire
// orAll returns nothing — even though the global branch should match independently.
// Fix: only include the session branch when session files actually exist in S3.
async function sessionHasFiles(sessionId: string): Promise<boolean> {
  const bucket = process.env.KB_S3_BUCKET_NAME;
  if (!bucket) return false;
  const res = await s3.send(new ListObjectsV2Command({
    Bucket: bucket,
    Prefix: `sessions/${sessionId}/`,
    MaxKeys: 5,
  }));
  return (res.Contents ?? []).some((obj) => !obj.Key?.endsWith('.metadata.json'));
}

function buildFilter(sessionId: string, includeSession: boolean): RetrievalFilter {
  if (!includeSession) {
    return { equals: { key: 'scope', value: 'global' } };
  }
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

const METADATA_FILTER_ENABLED = process.env.KB_METADATA_FILTER === 'true';

// Chunks below this score are considered irrelevant and are dropped before reaching the model.
// 0.40 matches the amber threshold shown in DocSourcesCard.
const MIN_RELEVANCE_SCORE = 0.40;

export async function retrieveChunks(query: string, sessionId?: string): Promise<KBChunk[]> {
  const kbId = process.env.KNOWLEDGE_BASE_ID;
  if (!kbId) throw new Error('KNOWLEDGE_BASE_ID is not set');

  let filter: RetrievalFilter | undefined;
  if (METADATA_FILTER_ENABLED && sessionId) {
    const hasFiles = await sessionHasFiles(sessionId);
    filter = buildFilter(sessionId, hasFiles);
  }

  console.log('[KB] filter:', filter ? JSON.stringify(filter) : 'none');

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

  const results = res.retrievalResults ?? [];
  console.log('[KB] results:', results.length, '— metadata on first chunk:', JSON.stringify(results[0]?.metadata ?? {}));

  return results
    .filter((r) => (r.score ?? 0) >= MIN_RELEVANCE_SCORE)
    .map((r) => ({
      text: r.content?.text ?? '',
      score: r.score ?? 0,
      source: {
        fileName: r.location?.s3Location?.uri?.split('/').pop() ?? 'unknown',
        uri: r.location?.s3Location?.uri ?? '',
      },
    }));
}
