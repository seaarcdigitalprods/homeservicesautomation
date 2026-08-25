'use server';

import { revalidatePath } from 'next/cache';

import { createEstimateRepository } from '@/server/db/estimate-repository';

export type EstimateResponseResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Customer-facing approve action for the public estimate page. Validates the
 * estimate by id + access token, transitions it to APPROVED, and revalidates
 * the page so the server component re-renders with the resolved status.
 */
export async function approveEstimateAction(
  estimateId: string,
  accessToken: string,
): Promise<EstimateResponseResult> {
  if (!estimateId || !accessToken) {
    return { ok: false, error: 'This estimate link is invalid.' };
  }
  const repo = createEstimateRepository();
  const updated = await repo.approveEstimate(estimateId, accessToken);
  if (!updated) {
    return {
      ok: false,
      error:
        'This estimate could not be approved. It may have already been resolved or the link is invalid.',
    };
  }
  revalidatePath(`/e/${estimateId}`);
  return { ok: true };
}

/**
 * Customer-facing reject action for the public estimate page. Requires a
 * non-empty reason, transitions the estimate to REJECTED with the reason, and
 * revalidates the page.
 */
export async function rejectEstimateAction(
  estimateId: string,
  accessToken: string,
  reason: string,
): Promise<EstimateResponseResult> {
  if (!estimateId || !accessToken) {
    return { ok: false, error: 'This estimate link is invalid.' };
  }
  const trimmed = reason.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Please let us know why you are declining this estimate.' };
  }
  const repo = createEstimateRepository();
  const updated = await repo.rejectEstimate(estimateId, accessToken, trimmed);
  if (!updated) {
    return {
      ok: false,
      error:
        'This estimate could not be declined. It may have already been resolved or the link is invalid.',
    };
  }
  revalidatePath(`/e/${estimateId}`);
  return { ok: true };
}
