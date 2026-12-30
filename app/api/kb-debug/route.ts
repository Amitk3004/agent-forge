// Temporary debug route — remove before production.
// GET /api/kb-debug?q=test   → queries KB with NO filter and returns raw metadata on each chunk.
// Use this to verify whether sidecar metadata (scope, sessionId) is actually indexed.

import { BedrockAgentRuntimeClient, RetrieveCommand } from '@aws-sdk/client-bedrock-agent-runtime';
import { awsRegion, awsCredentials } from '@/lib/aws';

const client = new BedrockAgentRuntimeClient({ region: awsRegion, credentials: awsCredentials });

export async function GET(req: Request) {
  const kbId = process.env.KNOWLEDGE_BASE_ID;
  if (!kbId) return Response.json({ error: 'KNOWLEDGE_BASE_ID not set' }, { status: 500 });

  const q = new URL(req.url).searchParams.get('q') ?? 'test';

  const res = await client.send(new RetrieveCommand({
    knowledgeBaseId: kbId,
    retrievalQuery: { text: q },
    retrievalConfiguration: { vectorSearchConfiguration: { numberOfResults: 5 } },
  }));

  const chunks = (res.retrievalResults ?? []).map((r) => ({
    score: r.score,
    metadata: r.metadata,         // ← this is what we need to inspect
    uri: r.location?.s3Location?.uri,
    textSnippet: (r.content?.text ?? '').slice(0, 80),
  }));

  return Response.json({ count: chunks.length, chunks });
}
