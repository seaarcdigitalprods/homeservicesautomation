'use client';

import { useState, useTransition, type FormEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';

import {
  approveEstimateAction,
  rejectEstimateAction,
  type EstimateResponseResult,
} from './actions';

export function EstimateResponseForm({
  estimateId,
  accessToken,
}: {
  estimateId: string;
  accessToken: string;
}) {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<'idle' | 'rejecting'>('idle');
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<EstimateResponseResult | null>(null);

  function handleApprove() {
    setResult(null);
    startTransition(async () => {
      const res = await approveEstimateAction(estimateId, accessToken);
      setResult(res);
    });
  }

  function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    startTransition(async () => {
      const res = await rejectEstimateAction(estimateId, accessToken, reason);
      setResult(res);
      if (res.ok) {
        setReason('');
        setMode('idle');
      }
    });
  }

  if (mode === 'rejecting') {
    return (
      <form onSubmit={handleReject} className="flex flex-col gap-3">
        <label htmlFor="rejection-reason" className="text-xs font-semibold text-muted">
          Reason for declining
        </label>
        <textarea
          id="rejection-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Tell us what needs to change so we can revise the estimate."
          className="min-h-24 w-full resize-y rounded-lg border bg-panel px-3 py-2 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand"
          aria-label="Reason for declining"
          disabled={pending}
        />
        {result && !result.ok ? (
          <p className="text-sm font-medium text-danger" role="alert">
            {result.error}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" variant="danger" disabled={pending}>
            {pending ? 'Sending…' : 'Send decline'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMode('idle');
              setResult(null);
            }}
            disabled={pending}
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {result && !result.ok ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {result.error}
        </p>
      ) : null}
      <Button variant="primary" onClick={handleApprove} disabled={pending} className="w-full">
        {pending ? 'Approving…' : 'Approve estimate'}
      </Button>
      <Button
        variant="secondary"
        onClick={() => setMode('rejecting')}
        disabled={pending}
        className="w-full"
      >
        Decline with feedback
      </Button>
      <p className="flex items-center justify-center gap-2 text-xs text-faint">
        <Badge variant="neutral">AI-assisted</Badge>
        Approving confirms the scope so we can schedule the work.
      </p>
    </div>
  );
}
