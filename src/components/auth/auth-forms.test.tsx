import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SignInForm } from '@/components/auth/auth-forms';
import type { AuthService } from '@/lib/auth/service';

function authServiceWithSignIn(signIn: AuthService['signIn']): AuthService {
  return {
    signIn,
    signUp: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  };
}

describe('SignInForm', () => {
  it('announces field validation before calling the service', () => {
    const signIn = vi.fn();
    render(<SignInForm service={authServiceWithSignIn(signIn)} />);

    fireEvent.click(screen.getByRole('button', { name: 'Sign in to your workspace' }));

    expect(screen.getByText('Enter a valid work email address.')).toBeInTheDocument();
    expect(
      screen.getByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('shows a service error without creating a client-side session', async () => {
    const signIn = vi
      .fn()
      .mockResolvedValue({ ok: false, message: 'Credentials were not accepted.' });
    render(<SignInForm service={authServiceWithSignIn(signIn)} />);

    fireEvent.change(screen.getByLabelText('Work email'), {
      target: { value: 'alex@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: 'valid-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to your workspace' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Credentials were not accepted.',
      ),
    );
    expect(signIn).toHaveBeenCalledWith({
      email: 'alex@example.com',
      password: 'valid-password',
    });
  });
});
