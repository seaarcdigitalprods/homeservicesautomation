import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { SignUpForm } from '@/components/auth/auth-forms';

export const metadata = { title: 'Create an account' };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const { invite } = await searchParams;
  return (
    <AuthPageShell
      prompt="Already have an account?"
      promptAction="Sign in"
      promptHref="/sign-in"
    >
      <SignUpForm invitationToken={invite} />
    </AuthPageShell>
  );
}
