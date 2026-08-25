import { NextResponse } from 'next/server';

import { hasPermission } from '@/server/permissions/permissions';
import { createReviewRepository } from '@/server/db/review-repository';
import type { ReviewSource } from '@/generated/prisma/enums';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

const VALID_SOURCES: readonly ReviewSource[] = ['GOOGLE', 'YELP', 'FACEBOOK'];

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

/**
 * Reviews API. Returns the review feed (optionally filtered by `rating`,
 * `source`, and/or `response`), the per-platform connection status, and the
 * unanswered count.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(
      org.status,
      org.status === 401 ? 'Sign in required.' : 'Organization not found.',
    );
  }
  if (!hasPermission(org.role, 'reviews:read')) {
    return jsonError(403, 'You do not have permission to view reviews.');
  }

  const url = new URL(request.url);
  const ratingParam = url.searchParams.get('rating');
  const sourceParam = url.searchParams.get('source');
  const responseParam = url.searchParams.get('response');
  const rating = ratingParam ? Number.parseInt(ratingParam, 10) : undefined;
  const validRating =
    rating !== undefined &&
    Number.isInteger(rating) &&
    rating >= 1 &&
    rating <= 5
      ? rating
      : undefined;
  const source =
    sourceParam && (VALID_SOURCES as readonly string[]).includes(sourceParam)
      ? (sourceParam as ReviewSource)
      : undefined;
  const responded =
    responseParam === 'responded'
      ? true
      : responseParam === 'unanswered'
        ? false
        : undefined;

  const repo = createReviewRepository();
  const [reviews, connections, unanswered] = await Promise.all([
    repo.listReviews(org.userId, org.organizationId, {
      rating: validRating,
      source,
      responded,
    }),
    repo.listReviewConnections(org.userId, org.organizationId),
    repo.countUnanswered(org.userId, org.organizationId),
  ]);

  return NextResponse.json({ ok: true, reviews, connections, unanswered });
}
