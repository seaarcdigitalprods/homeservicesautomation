'use client';

import { Ban, Calendar, FileText, UserPlus, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

import {
  convertLeadToCustomerAction,
  updateLeadStatusAction,
} from '../actions';

type LeadActionsProps = {
  leadId: string;
  orgSlug: string;
  status: 'NEW' | 'QUALIFYING' | 'QUALIFIED' | 'SCHEDULED' | 'CONVERTED' | 'LOST' | 'SPAM';
  canCreateEstimate: boolean;
  canSchedule: boolean;
  canConvert: boolean;
  canWrite: boolean;
};

const TERMINAL_STATUSES = new Set(['CONVERTED', 'LOST', 'SPAM']);

export function LeadActions({
  leadId,
  orgSlug,
  status,
  canCreateEstimate,
  canSchedule,
  canConvert,
  canWrite,
}: LeadActionsProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const terminal = TERMINAL_STATUSES.has(status);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) {
        router.refresh();
      } else {
        setError(res.error ?? 'Something went wrong.');
        notify(res.error ?? 'Something went wrong.', 'danger');
      }
    });
  }

  function handleConvert() {
    setError(null);
    startTransition(async () => {
      const res = await convertLeadToCustomerAction(leadId);
      if (res.ok) {
        notify('Lead converted to customer.');
        router.push(`/app/${orgSlug}/customers/${res.customerId}`);
      } else {
        setError(res.error);
        notify(res.error, 'danger');
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        {canCreateEstimate ? (
          <Button asChild variant="primary" disabled={pending}>
            <Link href={`/app/${orgSlug}/estimates/new`}>
              <FileText className="size-4" aria-hidden="true" />
              Create estimate
            </Link>
          </Button>
        ) : (
          <span />
        )}

        {canSchedule ? (
          <Button asChild variant="secondary" disabled={pending}>
            <Link href={`/app/${orgSlug}/schedule`}>
              <Calendar className="size-4" aria-hidden="true" />
              Schedule job
            </Link>
          </Button>
        ) : (
          <span />
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {canConvert ? (
          <Button
            type="button"
            variant="secondary"
            disabled={pending || status === 'CONVERTED'}
            onClick={handleConvert}
          >
            <UserPlus className="size-4" aria-hidden="true" />
            {status === 'CONVERTED' ? 'Converted' : 'Convert to customer'}
          </Button>
        ) : (
          <span />
        )}

        {canWrite ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending || terminal}
            onClick={() => run(() => updateLeadStatusAction(leadId, 'LOST'))}
          >
            <XCircle className="size-4" aria-hidden="true" />
            Mark lost
          </Button>
        ) : (
          <span />
        )}
      </div>

      {canWrite ? (
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={pending || terminal}
          onClick={() => run(() => updateLeadStatusAction(leadId, 'SPAM'))}
        >
          <Ban className="size-4" aria-hidden="true" />
          Mark spam
        </Button>
      ) : null}
    </div>
  );
}
