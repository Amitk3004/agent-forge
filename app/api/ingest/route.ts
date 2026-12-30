// Triggers a Bedrock Knowledge Base sync (ingestion job) and lets the client poll status.
// POST  /api/ingest        → start a job, returns { jobId }
// GET   /api/ingest?jobId= → returns { status, failureReasons }
//
// Status values: STARTING | IN_PROGRESS | COMPLETE | FAILED | STOPPING | STOPPED

import {
  BedrockAgentClient,
  StartIngestionJobCommand,
  GetIngestionJobCommand,
} from '@aws-sdk/client-bedrock-agent';
import { awsRegion, awsCredentials } from '@/lib/aws';

export const maxDuration = 10;

const bedrockAgent = new BedrockAgentClient({ region: awsRegion, credentials: awsCredentials });

function getKbEnvs() {
  const kbId = process.env.KNOWLEDGE_BASE_ID;
  const dataSourceId = process.env.KB_DATA_SOURCE_ID;
  if (!kbId || !dataSourceId) return null;
  return { kbId, dataSourceId };
}

export async function POST() {
  const envs = getKbEnvs();
  if (!envs) return new Response('KNOWLEDGE_BASE_ID or KB_DATA_SOURCE_ID is not set', { status: 500 });

  const res = await bedrockAgent.send(
    new StartIngestionJobCommand({
      knowledgeBaseId: envs.kbId,
      dataSourceId: envs.dataSourceId,
    }),
  );

  const jobId = res.ingestionJob?.ingestionJobId;
  if (!jobId) return new Response('No jobId returned from Bedrock', { status: 500 });

  return Response.json({ jobId });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const jobId = searchParams.get('jobId');
  if (!jobId) return new Response('jobId is required', { status: 400 });

  const envs = getKbEnvs();
  if (!envs) return new Response('KNOWLEDGE_BASE_ID or KB_DATA_SOURCE_ID is not set', { status: 500 });

  const res = await bedrockAgent.send(
    new GetIngestionJobCommand({
      knowledgeBaseId: envs.kbId,
      dataSourceId: envs.dataSourceId,
      ingestionJobId: jobId,
    }),
  );

  return Response.json({
    status: res.ingestionJob?.status ?? 'UNKNOWN',
    failureReasons: res.ingestionJob?.failureReasons ?? [],
  });
}
