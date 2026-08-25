'use client';

import { Check, Copy, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

import { sendEstimateAction, type SendEstimateResult } from '../actions';

type Props = {
  estimateId: string;
  status: 'DRAFT' | 'SENT' | 'VIEWED' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  accessToken: string;
};

/**
 * Owner-facing action stack on the estimate detail page. A DRAFT estimate shows
 * a "Send to customer" button; once sent (SENT/VIEWED) the shareable public link
 * is shown with a copy button. Resolved/expired estimates show nothing — the
 * page's status banner handles those states.
 */
export function EstimateOwnerActions({ estimateId, status, accessToken }: Props) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<SendEstimateResult | null>(null);
  const [copied, setCopied] = useState(false);

  const publicLink =
    typeof window === 'undefined'
      ? `/e/${estimateId}?token=${accessToken}`
      : `${window.location.origin}/e/${estimateId}?token=${accessToken}`;

  function handleSend() {
    setResult(null);
    startTransition(async () => {
      const res = await sendEstimateAction(estimateId);
      setResult(res);
      if (res.ok) {
        notify('Estimate sent — share the link with your customer.');
        router.refresh();
      }
    });
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      notify('Link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Could not copy the link — copy it manually.', 'danger');
    }
  }

  const error = result && !result.ok ? result.error : null;

  return (
    <div className="mt-4 flex flex-col gap-2.5">
      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'DRAFT' ? (
        <Button
          type="button"
          variant="primary"
          className="w-full"
          disabled={pending}
          onClick={handleSend}
        >
          <Send className="size-4" aria-hidden="true" />
          {pending ? 'Sending…' : 'Send to customer'}
        </Button>
      ) : null}

      {status === 'SENT' || status === 'VIEWED' ? (
        <div className="flex flex-col gap-2">
          <label
            htmlFor="public-link"
            className="text-[11px] font-semibold uppercase tracking-wide text-faint"
          >
            Customer link
          </label>
          <div className="flex items-center gap-2">
            <input
              id="public-link"
              readOnly
              value={`/e/${estimateId}?token=${accessToken}`}
              className="min-h-9 w-full truncate rounded-lg border bg-background px-3 font-mono text-xs text-muted"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopy}
              aria-label="Copy customer link"
            >
              {copied ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Copy className="size-4" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <a
            href={`/e/${estimateId}?token=${accessToken}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-brand hover:underline"
          >
            Open public preview ↗
          </a>
        </div>
      ) : null}
    </div>
  );
}
