import { NextResponse } from 'next/server';
import { credentialsAuthService } from '@/lib/auth/service';
import { boundedJson, rateLimit } from '@/lib/auth/request-guard';

export async function POST(request: Request) {
  if (!rateLimit(request, 'password-reset-request', 5, 15 * 60 * 1_000)) {
    return NextResponse.json({
      ok: true,
      message: 'If an account exists, a reset link is on its way.',
    });
  }
  let body: { email?: unknown };
  try {
    body = (await boundedJson(request)) as { email?: unknown };
  } catch {
    body = {};
  }
  return NextResponse.json(
    await credentialsAuthService.requestPasswordReset(String(body.email ?? '')),
  );
}
