// Scrubs infrastructure details from response text before it reaches the client.
// Applied as a TransformStream on every model response so a prompt-injection or
// model slip-up cannot leak internal S3 paths, bucket names, or AWS ARNs.

const S3_URI_RE = /s3:\/\/[^\s"'\\<>})\]]+/gi;
const AWS_ARN_RE = /arn:aws:[^\s"'\\<>})\]]+/gi;
// session file paths like sessions/<uuid>/<filename> (with or without leading slash)
const SESSION_PATH_RE = /sessions\/[0-9a-f-]{36}\/[^\s"'\\<>})\]]+/gi;

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeInfraText(text: string): string {
  const bucket = process.env.KB_S3_BUCKET_NAME;
  let out = text
    .replace(S3_URI_RE, '[file reference]')
    .replace(AWS_ARN_RE, '[AWS resource]')
    .replace(SESSION_PATH_RE, '[file reference]');
  if (bucket) {
    out = out.replace(new RegExp(escapeRe(bucket), 'gi'), '[bucket]');
  }
  return out;
}

export function createSanitizingTransform(): TransformStream<Uint8Array, Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  return new TransformStream({
    transform(chunk, controller) {
      const text = decoder.decode(chunk, { stream: true });
      controller.enqueue(encoder.encode(sanitizeInfraText(text)));
    },
  });
}

// Wraps a Response so its body passes through the sanitizing transform.
export function withSanitizedBody(response: Response): Response {
  if (!response.body) return response;
  return new Response(
    response.body.pipeThrough(createSanitizingTransform()),
    response,
  );
}
