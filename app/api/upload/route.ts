// Returns a presigned S3 PUT URL for direct browser-to-S3 upload.
// Also creates the .metadata.json sidecar from the server so the
// Knowledge Base filter can distinguish session docs from global ones.
//
// The S3 bucket must have CORS configured to allow PUT from the app's origin.
// Example CORS rule (S3 console → Permissions → CORS):
// [{ "AllowedHeaders": ["*"], "AllowedMethods": ["PUT"],
//    "AllowedOrigins": ["http://localhost:3000", "https://your-domain.vercel.app"],
//    "ExposeHeaders": ["ETag"] }]

import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { awsRegion, awsCredentials } from '@/lib/aws';

export const maxDuration = 10;

// requestChecksumCalculation: 'WHEN_REQUIRED' prevents the SDK from embedding a
// CRC32 checksum in the presigned URL query string. SDK v3.713+ adds checksums by
// default; a presigned URL gets the CRC32 of an empty body, which never matches
// the actual file the browser uploads — causing a SignatureDoesNotMatch error.
const s3 = new S3Client({
  region: awsRegion,
  credentials: awsCredentials,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const fileName = searchParams.get('fileName');
  const sessionId = searchParams.get('sessionId');
  const contentType = searchParams.get('contentType') ?? 'application/octet-stream';

  if (!fileName || !sessionId) {
    return new Response('fileName and sessionId are required', { status: 400 });
  }

  if (!ALLOWED_TYPES.has(contentType)) {
    return new Response('Unsupported file type. Allowed: PDF, DOCX, TXT.', { status: 400 });
  }

  const bucket = process.env.KB_S3_BUCKET_NAME;
  if (!bucket) return new Response('KB_S3_BUCKET_NAME is not set', { status: 500 });

  // Keep only safe characters in the file name
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `sessions/${sessionId}/${safeName}`;

  // Write the metadata sidecar from the server so the client never touches it
  const sidecar = { metadataAttributes: { scope: 'session', sessionId } };
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `${key}.metadata.json`,
      Body: JSON.stringify(sidecar),
      ContentType: 'application/json',
    }),
  );

  // Generate a presigned PUT URL valid for 5 minutes
  const signedUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
    { expiresIn: 300 },
  );

  return Response.json({ url: signedUrl, key });
}
