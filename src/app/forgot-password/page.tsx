import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { ForgotPasswordForm } from '@/components/auth/auth-forms';

export const metadata = { title: 'Reset password' };

export default function ForgotPasswordPage() {
  return (
    <AuthPageShell
      prompt="Remembered your password?"
      promptAction="Sign in"
      promptHref="/sign-in"
    >
      <ForgotPasswordForm />
    </AuthPageShell>
  );
}
