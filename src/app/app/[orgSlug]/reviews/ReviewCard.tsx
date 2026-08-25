'use client';

import { Check, Copy, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';
import type { ReviewSummary } from '@/server/db/review-repository';

type SentimentTone = 'success' | 'danger' | 'neutral';

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  GOOGLE: 'Google',
  YELP: 'Yelp',
  FACEBOOK: 'Facebook',
};

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

function sentimentTone(sentiment: string): SentimentTone {
  const value = sentiment.toLowerCase();
  if (value.includes('pos')) return 'success';
  if (value.includes('neg')) return 'danger';
  return 'neutral';
}

function sentimentLabel(sentiment: string): string {
  const tone = sentimentTone(sentiment);
  return tone === 'success' ? 'Positive' : tone === 'danger' ? 'Negative' : 'Neutral';
}

function relativeTime(value: string): string {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(date);
}

const BODY_CLAMP = 220;

export function ReviewCard({ review }: { review: ReviewSummary }) {
  const { notify } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const isAnswered = review.responseStatus === 'PUBLISHED';
  const hasLongBody = review.body !== null && review.body.length > BODY_CLAMP;
  const visibleBody = review.body
    ? expanded || !hasLongBody
      ? review.body
      : `${review.body.slice(0, BODY_CLAMP).trimEnd()}…`
    : null;

  async function handleCopy() {
    if (!review.aiSuggestedResponse) return;
    try {
      await navigator.clipboard.writeText(review.aiSuggestedResponse);
      setCopied(true);
      notify('Response copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      notify('Could not copy. Select the text and copy manually.', 'danger');
    }
  }

  return (
    <Card>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{review.authorName}</p>
            <p className="mt-0.5 text-xs text-faint">
              {sourceLabel(review.source)} · {relativeTime(review.publishedAt)}
            </p>
          </div>
          <Badge variant="brand" className="shrink-0">
            {sourceLabel(review.source)}
          </Badge>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <span
            className="text-sm tracking-wide text-warning"
            aria-label={`${review.rating} out of 5 stars`}
          >
            {'★'.repeat(review.rating)}
            {'☆'.repeat(5 - review.rating)}
          </span>
          <span className="text-xs text-faint">{review.rating}.0</span>
        </div>

        {visibleBody ? <p className="mt-2 text-sm leading-6 text-muted">{visibleBody}</p> : null}
        {hasLongBody ? (
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            className="mt-1 text-xs font-semibold text-brand hover:underline"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        ) : null}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {review.aiSentiment ? (
            <Badge variant={sentimentTone(review.aiSentiment)}>
              {sentimentLabel(review.aiSentiment)}
            </Badge>
          ) : null}
          <Badge variant={isAnswered ? 'neutral' : 'warning'}>
            {isAnswered ? 'Responded' : 'Needs response'}
          </Badge>
        </div>

        {review.aiSuggestedResponse ? (
          <div className="mt-3 rounded-lg border border-brand-soft bg-brand-soft p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-dark">
                <Sparkles className="size-3.5" aria-hidden="true" />
                AI-suggested response
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md bg-panel px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-background',
                  copied && 'text-success',
                )}
              >
                {copied ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-2 text-sm leading-6 text-foreground">
              {review.aiSuggestedResponse}
            </p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
