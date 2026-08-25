import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { SignInForm } from '@/components/auth/auth-forms';

export const metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <AuthPageShell
      prompt="New to JobPilot?"
      promptAction="Create an account"
      promptHref="/sign-up"
    >
      <SignInForm />
    </AuthPageShell>
  );
}
