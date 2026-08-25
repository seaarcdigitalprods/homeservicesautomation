'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

type RemoveMemberButtonProps = {
  orgSlug: string;
  id: string;
  kind: 'member' | 'invitation';
  disabled?: boolean;
};

export function RemoveMemberButton({ orgSlug, id, kind, disabled }: RemoveMemberButtonProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();

  function handleRemove() {
    const verb = kind === 'invitation' ? 'revoke this invitation' : 'remove this member';
    if (!window.confirm(`Are you sure you want to ${verb}?`)) return;

    startTransition(async () => {
      const response = await fetch(
        `/api/orgs/${orgSlug}/team?kind=${kind}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      );
      if (response.ok) {
        notify(kind === 'invitation' ? 'Invitation revoked.' : 'Member removed.');
        router.refresh();
      } else {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        notify(data?.message ?? 'Unable to complete this action.', 'danger');
      }
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={handleRemove}
      disabled={pending || disabled}
      className="text-danger hover:bg-danger-soft hover:text-danger"
    >
      {pending ? 'Removing…' : 'Remove'}
    </Button>
  );
}
