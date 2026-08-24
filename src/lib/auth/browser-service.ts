'use client';

import { signIn } from 'next-auth/react';
import type { AuthService, AuthServiceResult } from '@/lib/auth/service';
import type { SignInValues, SignUpValues } from '@/lib/auth/schemas';

async function post(path: string, body: unknown): Promise<AuthServiceResult> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.json() as Promise<AuthServiceResult>;
}

async function establishSession(values: SignInValues): Promise<AuthServiceResult> {
  const response = await signIn('credentials', {
    ...values,
    redirect: false,
    callbackUrl: '/onboarding',
  });
  if (!response?.ok) return { ok: false, message: 'Invalid email or password.' };
  window.location.assign(response.url ?? '/onboarding');
  return { ok: true, redirectTo: response.url ?? '/onboarding' };
}

export const browserAuthService: AuthService = {
  signIn: establishSession,
  async signUp(values: SignUpValues) {
    const result = await post('/api/auth/sign-up', values);
    return result.ok
      ? establishSession({ email: values.email, password: values.password })
      : result;
  },
  requestPasswordReset(email) {
    return post('/api/auth/request-password-reset', { email });
  },
  async resetPassword(values) {
    const result = await post('/api/auth/reset-password', values);
    if (result.ok) window.location.assign(result.redirectTo ?? '/sign-in');
    return result;
  },
};
