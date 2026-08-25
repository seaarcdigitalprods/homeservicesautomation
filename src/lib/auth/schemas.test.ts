import { describe, expect, it } from 'vitest';

import { resetPasswordSchema, signInSchema, signUpSchema } from '@/lib/auth/schemas';

describe('auth validation schemas', () => {
  it('requires valid sign-in credentials', () => {
    expect(
      signInSchema.safeParse({ email: 'not-an-email', password: 'short' }).success,
    ).toBe(false);
    expect(
      signInSchema.safeParse({ email: 'alex@example.com', password: 'password123' })
        .success,
    ).toBe(true);
  });

  it('enforces a stronger account password and matching reset confirmation', () => {
    expect(
      signUpSchema.safeParse({
        name: 'Alex Morgan',
        email: 'alex@example.com',
        password: 'password123',
      }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({
        resetToken: 'a'.repeat(24),
        password: 'a-secure-password',
        confirmPassword: 'different-password',
      }).success,
    ).toBe(false);
  });
});
