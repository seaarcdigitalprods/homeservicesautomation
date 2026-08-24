type Bucket = { count: number; resetAt: number };

type GuardState = typeof globalThis & { homeservicesAuthBuckets?: Map<string, Bucket> };
const globalState = globalThis as GuardState;

function buckets() {
  globalState.homeservicesAuthBuckets ??= new Map();
  return globalState.homeservicesAuthBuckets;
}

export function requestIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown'
  );
}

export function rateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const key = `${scope}:${requestIp(request)}`;
  const bucket = buckets().get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets().set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export async function boundedJson(
  request: Request,
  maximumBytes = 8_192,
): Promise<unknown> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > maximumBytes) throw new Error('Request body is too large.');
  const body = await request.text();
  if (body.length > maximumBytes) throw new Error('Request body is too large.');
  return JSON.parse(body) as unknown;
}
