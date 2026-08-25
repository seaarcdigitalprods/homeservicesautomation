'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

const FIELD_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

export type InviteRoleOption = { value: string; label: string };

type InviteFormProps = {
  orgSlug: string;
  roles: readonly InviteRoleOption[];
};

export function InviteForm({ orgSlug, roles }: InviteFormProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="primary" size="sm">
          <Plus className="size-4" aria-hidden="true" />
          Invite member
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Invite a team member</DialogTitle>
        <DialogDescription>
          They will receive an email with a link to join your workspace.
        </DialogDescription>
        <InviteFormBody orgSlug={orgSlug} roles={roles} onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function InviteFormBody({
  orgSlug,
  roles,
  onSuccess,
}: {
  orgSlug: string;
  roles: readonly InviteRoleOption[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get('email') ?? '').trim();
    const role = String(formData.get('role') ?? '');
    if (!email) {
      setError('Enter an email address.');
      return;
    }

    startTransition(async () => {
      const response = await fetch(`/api/orgs/${orgSlug}/team`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, role }),
      });
      if (response.ok) {
        notify('Invitation sent.');
        onSuccess?.();
        router.refresh();
      } else {
        const data = (await response.json().catch(() => null)) as { message?: string } | null;
        const message = data?.message ?? 'Unable to send invitation.';
        setError(message);
        notify(message, 'danger');
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
      <div>
        <label htmlFor="invite-email" className="text-xs font-semibold text-muted">
          Email
        </label>
        <input
          id="invite-email"
          name="email"
          type="email"
          required
          placeholder="teammate@company.com"
          disabled={pending}
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label htmlFor="invite-role" className="text-xs font-semibold text-muted">
          Role
        </label>
        <select
          id="invite-role"
          name="role"
          defaultValue={roles[0]?.value ?? 'TECHNICIAN'}
          disabled={pending}
          className={FIELD_CLASS}
        >
          {roles.map((role) => (
            <option key={role.value} value={role.value}>
              {role.label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" disabled={pending} onClick={() => onSuccess?.()}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? 'Sending…' : 'Send invitation'}
        </Button>
      </div>
    </form>
  );
}
