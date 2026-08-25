import { Star } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { createReviewRepository } from '@/server/db/review-repository';
import type { ReviewSource } from '@/generated/prisma/enums';

import { ReviewCard } from './ReviewCard';

export const metadata = { title: 'Reviews' };
export const dynamic = 'force-dynamic';

const PLATFORMS: ReadonlyArray<{
  source: ReviewSource;
  label: string;
  monogram: string;
}> = [
  { source: 'GOOGLE', label: 'Google', monogram: 'G' },
  { source: 'YELP', label: 'Yelp', monogram: 'Y' },
  { source: 'FACEBOOK', label: 'Facebook', monogram: 'F' },
];

const VALID_SOURCES: readonly ReviewSource[] = ['GOOGLE', 'YELP', 'FACEBOOK'];

type PlatformAggregate = {
  count: number;
  average: number;
  recent: number;
};

function emptyPlatformAggregate(): PlatformAggregate {
  return { count: 0, average: 0, recent: 0 };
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
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ rating?: string; source?: string; response?: string }>;
}) {
  const { orgSlug } = await params;
  const filters = await searchParams;
  const session = await resolveSessionOrganization(orgSlug);

  const repo = createReviewRepository();
  const [reviews, connections, unanswered] = await Promise.all([
    repo.listReviews(session.userId, session.organizationId),
    repo.listReviewConnections(session.userId, session.organizationId),
    repo.countUnanswered(session.userId, session.organizationId),
  ]);

  const ratingParam = filters.rating ? Number.parseInt(filters.rating, 10) : undefined;
  const validRating =
    ratingParam !== undefined &&
    Number.isInteger(ratingParam) &&
    ratingParam >= 1 &&
    ratingParam <= 5
      ? ratingParam
      : undefined;
  const sourceFilter =
    filters.source && (VALID_SOURCES as readonly string[]).includes(filters.source)
      ? (filters.source as ReviewSource)
      : undefined;
  const respondedFilter =
    filters.response === 'responded'
      ? true
      : filters.response === 'unanswered'
        ? false
        : undefined;

  // Per-platform aggregates (over all reviews, independent of the feed filter).
  const aggregates = new Map<ReviewSource, PlatformAggregate>();
  for (const platform of PLATFORMS) aggregates.set(platform.source, emptyPlatformAggregate());
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  for (const review of reviews) {
    const agg = aggregates.get(review.source);
    if (!agg) continue;
    agg.count += 1;
    agg.average += review.rating;
    if (new Date(review.publishedAt).getTime() >= thirtyDaysAgo) agg.recent += 1;
  }
  for (const agg of aggregates.values()) {
    agg.average = agg.count > 0 ? Math.round((agg.average / agg.count) * 10) / 10 : 0;
  }

  const connectionBySource = new Map(connections.map((connection) => [connection.source, connection]));

  const averageRating =
    reviews.length > 0
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10
      : 0;

  const filtered = reviews.filter((review) => {
    if (validRating && review.rating !== validRating) return false;
    if (sourceFilter && review.source !== sourceFilter) return false;
    if (respondedFilter === true && review.responseStatus !== 'PUBLISHED') return false;
    if (respondedFilter === false && review.responseStatus === 'PUBLISHED') return false;
    return true;
  });

  return (
    <AppShell
      activeItem="Reviews"
      title="Reviews"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div>
        <h1 className="text-xl font-bold tracking-tight">Reviews</h1>
        <p className="mt-1 text-sm text-muted">
          {reviews.length === 0
            ? 'Connect a review platform to start pulling in customer feedback.'
            : `${reviews.length} review${reviews.length === 1 ? '' : 's'} · ${averageRating} avg · ${unanswered} need${unanswered === 1 ? 's' : ''} a response`}
        </p>
      </div>

      <section aria-label="Connected platforms" className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PLATFORMS.map((platform) => {
          const agg = aggregates.get(platform.source)!;
          const connection = connectionBySource.get(platform.source);
          const connected = connection?.state === 'CONNECTED';
          return (
            <Card key={platform.source}>
              <div className="p-4">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-extrabold text-brand-dark">
                    {platform.monogram}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{platform.label}</p>
                    <p className="mt-0.5 text-[11px] text-faint">
                      <Badge variant={connected ? 'success' : 'neutral'} className="mr-1">
                        {connected ? 'Connected' : 'Not connected'}
                      </Badge>
                      {connected && connection?.lastSyncedAt
                        ? `synced ${relativeTime(connection.lastSyncedAt)}`
                        : connected
                          ? 'synced'
                          : '—'}
                    </p>
                  </div>
                </div>
                <div className="mt-3.5 flex justify-between gap-2 border-t pt-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-faint">Rating</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums">
                      {agg.count > 0 ? agg.average.toFixed(1) : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-faint">Reviews</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums">{agg.count}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-faint">New</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums text-success">
                      {agg.recent > 0 ? `+${agg.recent}` : '0'}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
        <Card className="flex min-h-[124px] flex-col items-center justify-center gap-1.5 border-dashed text-muted">
          <Star className="size-5" aria-hidden="true" />
          <span className="text-xs font-semibold">Connect platform</span>
          <span className="text-[11px]">Angi · BBB · HomeAdvisor</span>
        </Card>
      </section>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <form method="get" className="flex flex-wrap items-center gap-2" aria-label="Filter reviews">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted">
            Rating
            <select
              name="rating"
              defaultValue={validRating ? String(validRating) : 'all'}
              className="min-h-8 rounded-lg border bg-panel px-2 text-xs text-foreground"
            >
              <option value="all">All</option>
              <option value="5">5 stars</option>
              <option value="4">4+ stars</option>
              <option value="3">3 stars</option>
              <option value="2">2 stars</option>
              <option value="1">1 star</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted">
            Source
            <select
              name="source"
              defaultValue={sourceFilter ?? 'all'}
              className="min-h-8 rounded-lg border bg-panel px-2 text-xs text-foreground"
            >
              <option value="all">All</option>
              <option value="GOOGLE">Google</option>
              <option value="YELP">Yelp</option>
              <option value="FACEBOOK">Facebook</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted">
            Response
            <select
              name="response"
              defaultValue={
                respondedFilter === true
                  ? 'responded'
                  : respondedFilter === false
                    ? 'unanswered'
                    : 'all'
              }
              className="min-h-8 rounded-lg border bg-panel px-2 text-xs text-foreground"
            >
              <option value="all">All</option>
              <option value="responded">Responded</option>
              <option value="unanswered">Needs response</option>
            </select>
          </label>
          <button type="submit" className="min-h-8 rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark">
            Apply filters
          </button>
          {(validRating || sourceFilter || respondedFilter !== undefined) && (
            <Link
              href={`/app/${session.organizationSlug}/reviews`}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Clear
            </Link>
          )}
        </form>
        <p className="text-xs text-muted">{filtered.length} shown</p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={reviews.length === 0 ? 'No reviews yet' : 'No reviews match these filters'}
          description={
            reviews.length === 0
              ? 'Once you connect Google, Yelp, or Facebook, customer reviews will appear here with AI-drafted responses.'
              : 'Try a different rating or source, or clear the filters.'
          }
        />
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {filtered.map((review) => (
            <ReviewCard key={review.id} review={review} />
          ))}
        </div>
      )}
    </AppShell>
  );
}
