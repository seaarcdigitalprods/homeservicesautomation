'use client';

import { AppShell } from '@/components/layout/app-shell';
import { ErrorState } from '@/components/ui/error-state';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <AppShell title="Workspace">
      <ErrorState
        title="We couldn’t load this workspace page"
        description="Your permissions or a data request may have changed. Try again or contact an owner."
        onRetry={reset}
      />
    </AppShell>
  );
}
