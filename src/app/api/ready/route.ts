import { NextResponse } from 'next/server';

import { validateRuntimeEnv } from '@/env';

export const dynamic = 'force-dynamic';

export function GET() {
  try {
    const env = validateRuntimeEnv();

    return NextResponse.json({
      status: 'ready',
      databasePoolSize: env.DATABASE_POOL_SIZE,
      demoMode: env.DEMO_MODE,
    });
  } catch {
    return NextResponse.json({ status: 'not_ready' }, { status: 503 });
  }
}
