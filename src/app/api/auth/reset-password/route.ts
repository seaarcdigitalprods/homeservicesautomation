import { NextResponse } from 'next/server';
import { credentialsAuthService } from '@/lib/auth/service';
import { boundedJson, rateLimit } from '@/lib/auth/request-guard';

export async function POST(request: Request) {
  if (!rateLimit(request, 'password-reset', 8, 15 * 60 * 1_000)) {
    return NextResponse.json(
      { ok: false, message: 'This reset link is invalid or expired.' },
      { status: 429 },
    );
  }
  let body: unknown;
  try {
    body = await boundedJson(request);
  } catch {
    return NextResponse.json(
      { ok: false, message: 'This reset link is invalid or expired.' },
      { status: 400 },
    );
  }
  const result = await credentialsAuthService.resetPassword(
    body as { resetToken: string; password: string },
  );
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
