import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { ResetPasswordForm } from '@/components/auth/auth-forms';

export const metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthPageShell
      prompt="Need a reset link?"
      promptAction="Request one"
      promptHref="/forgot-password"
    >
      <ResetPasswordForm initialResetToken={token} />
    </AuthPageShell>
  );
}
