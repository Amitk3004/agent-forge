// List and delete files in the Knowledge Base S3 bucket.
// GET    /api/files?scope=global              → global files (KB_GLOBAL_PREFIX env var, default "global/")
// GET    /api/files?scope=session&sessionId=X → session files (sessions/X/ prefix)
// GET    /api/files?scope=debug               → lists all keys at the bucket root (dev only, to find actual prefixes)
// DELETE /api/files?key=sessions/X/file.pdf  → delete a session file + its sidecar

import { S3Client, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { awsRegion, awsCredentials } from '@/lib/aws';

export const maxDuration = 10;

const s3 = new S3Client({ region: awsRegion, credentials: awsCredentials });

function getBucket() {
  const bucket = process.env.KB_S3_BUCKET_NAME;
  if (!bucket) return null;
  return bucket;
}

export async function GET(req: Request) {
  const bucket = getBucket();
  if (!bucket) return new Response('KB_S3_BUCKET_NAME is not set', { status: 500 });

  const { searchParams } = new URL(req.url);
  const scope = searchParams.get('scope');
  const sessionId = searchParams.get('sessionId');

  // Debug scope: list everything at bucket root so you can find the real prefix
  if (scope === 'debug') {
    const res = await s3.send(new ListObjectsV2Command({ Bucket: bucket }));
    return Response.json({
      keys: (res.Contents ?? []).map((o) => o.Key),
      globalPrefixUsed: process.env.KB_GLOBAL_PREFIX ?? 'global/',
    });
  }

  // KB_GLOBAL_PREFIX lets you match whatever folder your files are actually in.
  // Default: "global/" — set to "" if files are at the bucket root.
  const globalPrefix = process.env.KB_GLOBAL_PREFIX ?? 'global/';

  const prefix =
    scope === 'session' && sessionId
      ? `sessions/${sessionId}/`
      : globalPrefix;

  const res = await s3.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }),
  );

  const files = (res.Contents ?? [])
    .filter((obj) => obj.Key && !obj.Key.endsWith('/') && !obj.Key.endsWith('.metadata.json'))
    .map((obj) => ({
      key: obj.Key ?? '',
      name: obj.Key?.split('/').pop() ?? '',
      size: obj.Size ?? 0,
      lastModified: obj.LastModified?.toISOString() ?? '',
    }));

  return Response.json({ files });
}

export async function DELETE(req: Request) {
  const bucket = getBucket();
  if (!bucket) return new Response('KB_S3_BUCKET_NAME is not set', { status: 500 });

  const { searchParams } = new URL(req.url);
  const key = searchParams.get('key');
  if (!key) return new Response('key is required', { status: 400 });

  // Safety: only session files can be deleted through this endpoint
  if (!key.startsWith('sessions/')) {
    return new Response('Only session files can be deleted', { status: 403 });
  }

  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  // Also remove the sidecar if present (ignore errors — it may not exist)
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: `${key}.metadata.json` })).catch(() => {});

  // Ingestion is triggered automatically by an S3 event notification → Lambda.
  // No explicit StartIngestionJob call needed here.

  return Response.json({ deleted: key });
}
