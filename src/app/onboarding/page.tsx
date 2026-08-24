import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { requireSessionContext } from '@/lib/auth/session';

export const metadata = { title: 'Set up your workspace' };

export default async function OnboardingPage() {
  const session = await requireSessionContext();
  return (
    <AppShell title="Set up your workspace" orgSlug={session.organizationSlug}>
      <h1 className="sr-only">Set up your workspace</h1>
      <EmptyState
        title="Your workspace is ready"
        description="The JobPilot application foundation is in place. Domain workflows will appear here as they are implemented."
      />
      <div className="mt-6 flex justify-center">
        <Button asChild>
          <Link href={`/app/${session.organizationSlug}/dashboard`}>
            Go to dashboard
          </Link>
        </Button>
      </div>
    </AppShell>
  );
}
