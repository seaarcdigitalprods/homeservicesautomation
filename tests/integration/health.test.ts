import { describe, expect, it } from 'vitest';

import { GET } from '@/app/api/health/route';

describe('health endpoint', () => {
  it('reports a live service', async () => {
    const response = GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: 'ok', service: 'homeservices' });
  });
});
