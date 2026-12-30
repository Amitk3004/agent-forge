// Server-only: per-session daily token quota backed by DynamoDB.
// Disabled automatically when DYNAMODB_QUOTAS_TABLE is unset (local dev without DynamoDB).

import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { awsRegion, awsCredentials } from './aws';

export const QUOTA_ENABLED = Boolean(process.env.DYNAMODB_QUOTAS_TABLE);
const TABLE = process.env.DYNAMODB_QUOTAS_TABLE ?? 'agentforge-quotas';
export const MAX_TOKENS = parseInt(process.env.MAX_TOKENS_PER_DAY ?? '20000', 10);

let _client: DynamoDBClient | null = null;
function client(): DynamoDBClient {
  if (!_client) _client = new DynamoDBClient({ region: awsRegion, credentials: awsCredentials });
  return _client;
}

function todayUTC(): string {
  return new Date().toISOString().split('T')[0]; // YYYY-MM-DD
}

function tomorrowTTL(): number {
  const d = new Date();
  // Set to start of day after tomorrow to survive DynamoDB TTL cleanup lag (up to 48 h)
  d.setUTCDate(d.getUTCDate() + 2);
  d.setUTCHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

export async function checkQuota(
  sessionId: string,
): Promise<{ allowed: boolean; tokensUsed: number }> {
  if (!QUOTA_ENABLED) return { allowed: true, tokensUsed: 0 };

  try {
    const res = await client().send(
      new GetItemCommand({ TableName: TABLE, Key: { sessionId: { S: sessionId } } }),
    );
    const item = res.Item;
    if (!item || item.date?.S !== todayUTC()) return { allowed: true, tokensUsed: 0 };
    const tokensUsed = Number(item.tokens?.N ?? '0');
    return { allowed: tokensUsed < MAX_TOKENS, tokensUsed };
  } catch (err) {
    console.error('[Quota] check failed:', err);
    return { allowed: true, tokensUsed: 0 }; // fail open — don't block on infra error
  }
}

export async function incrementQuota(sessionId: string, tokens: number): Promise<void> {
  if (!QUOTA_ENABLED || tokens <= 0) return;

  const today = todayUTC();
  const ttl = tomorrowTTL();

  try {
    // Atomically add tokens; condition ensures we're still on the same calendar day.
    await client().send(
      new UpdateItemCommand({
        TableName: TABLE,
        Key: { sessionId: { S: sessionId } },
        UpdateExpression: 'ADD #t :delta SET #d = :date, #ttl = :ttl',
        ConditionExpression: 'attribute_not_exists(sessionId) OR #d = :date',
        ExpressionAttributeNames: { '#t': 'tokens', '#d': 'date', '#ttl': 'ttl' },
        ExpressionAttributeValues: {
          ':delta': { N: String(tokens) },
          ':date': { S: today },
          ':ttl': { N: String(ttl) },
        },
      }),
    );
  } catch (err: unknown) {
    if ((err as { name?: string }).name === 'ConditionalCheckFailedException') {
      // Date changed since the last request — reset the counter for the new day.
      try {
        await client().send(
          new UpdateItemCommand({
            TableName: TABLE,
            Key: { sessionId: { S: sessionId } },
            UpdateExpression: 'SET #t = :delta, #d = :date, #ttl = :ttl',
            ExpressionAttributeNames: { '#t': 'tokens', '#d': 'date', '#ttl': 'ttl' },
            ExpressionAttributeValues: {
              ':delta': { N: String(tokens) },
              ':date': { S: today },
              ':ttl': { N: String(ttl) },
            },
          }),
        );
      } catch (resetErr) {
        console.error('[Quota] day-reset failed:', resetErr);
      }
    } else {
      console.error('[Quota] increment failed:', err);
    }
  }
}
