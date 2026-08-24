import { NextResponse } from 'next/server';
import { credentialsAuthService } from '@/lib/auth/service';
import { boundedJson, rateLimit } from '@/lib/auth/request-guard';
import type { SignUpValues } from '@/lib/auth/schemas';

export async function POST(request: Request) {
  if (!rateLimit(request, 'sign-up', 5, 15 * 60 * 1_000)) {
    return NextResponse.json(
      { ok: false, message: 'Please try again later.' },
      { status: 429 },
    );
  }
  let body: unknown;
  try {
    body = await boundedJson(request);
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Unable to create this account.' },
      { status: 400 },
    );
  }
  const result = await credentialsAuthService.signUp(body as SignUpValues);
  return NextResponse.json(result, { status: result.ok ? 201 : 400 });
}
