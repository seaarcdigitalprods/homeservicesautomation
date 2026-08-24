import { describe, expect, it } from 'vitest';

import { boundedJson, rateLimit } from '@/lib/auth/request-guard';

describe('public auth request guards', () => {
  it('enforces a per-IP limit and body size cap', async () => {
    const request = new Request('http://localhost/auth', {
      headers: { 'x-forwarded-for': '198.51.100.31' },
    });
    expect(rateLimit(request, 'test-limit', 1, 60_000)).toBe(true);
    expect(rateLimit(request, 'test-limit', 1, 60_000)).toBe(false);
    await expect(
      boundedJson(
        new Request('http://localhost/auth', {
          method: 'POST',
          body: JSON.stringify({ value: 'x'.repeat(50) }),
        }),
        16,
      ),
    ).rejects.toThrow('Request body is too large.');
  });
});
