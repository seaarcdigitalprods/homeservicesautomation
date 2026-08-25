'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createEstimateRepository } from '@/server/db/estimate-repository';
import { getAIProvider } from '@/server/providers/ai';
import { getStorageProvider } from '@/server/providers/storage';
import { generateEstimate, type PhotoFile } from '@/server/services/estimate-generation';

export type GenerateEstimateResult =
  { ok: true; estimateId: string } | { ok: false; error: string };

export type SendEstimateResult = { ok: true } | { ok: false; error: string };

/** Maximum number of photos accepted in a single generation request. */
const MAX_PHOTOS = 10;

/**
 * Read photos from a FormData `photos` field and convert them to the
 * {@link PhotoFile} shape the generation service expects. Non-image entries are
 * skipped so a stray form field can't poison the vision request.
 */
async function readPhotoFiles(formData: FormData): Promise<PhotoFile[]> {
  const files = formData
    .getAll('photos')
    .filter((entry): entry is File => entry instanceof File);
  const photos: PhotoFile[] = [];
  for (const file of files) {
    if (photos.length >= MAX_PHOTOS) break;
    if (!file.type.startsWith('image/') || file.size === 0) continue;
    photos.push({
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
      originalName: file.name || 'photo',
    });
  }
  return photos;
}

/**
 * Owner-facing action that turns a job description (plus optional template and
 * photos) into an AI-generated DRAFT estimate. Resolves the signed-in session,
 * enforces `estimates:write`, and wires the production AI/storage/repository
 * providers into {@link generateEstimate}. Returns the new estimate id so the
 * client can navigate to the estimate builder page.
 */
export async function generateEstimateAction(
  formData: FormData,
): Promise<GenerateEstimateResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to create an estimate.' };
  if (!hasPermission(ctx.role, 'estimates:write')) {
    return { ok: false, error: 'You do not have permission to create estimates.' };
  }

  const jobDescription = String(formData.get('jobDescription') ?? '').trim();
  if (jobDescription.length === 0) {
    return { ok: false, error: 'Describe the job so the AI can scope the estimate.' };
  }
  const templateId = String(formData.get('templateId') ?? '').trim() || null;

  let photos: PhotoFile[];
  try {
    photos = await readPhotoFiles(formData);
  } catch {
    return {
      ok: false,
      error: 'One or more photos could not be read. Try uploading again.',
    };
  }

  const repo = createEstimateRepository();
  let estimateId: string;
  try {
    const estimate = await generateEstimate(
      { ai: getAIProvider(), storage: getStorageProvider(), repo },
      {
        organizationId: ctx.organizationId,
        createdById: ctx.userId,
        jobDescription,
        templateId,
        photos,
      },
    );
    estimateId = estimate.id;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Estimate generation failed.';
    return { ok: false, error: message };
  }

  revalidatePath(`/app/${ctx.organizationSlug}/estimates`);
  return { ok: true, estimateId };
}

/**
 * Owner-facing action that sends a DRAFT estimate to the customer by
 * transitioning it to SENT (the public link is then shareable). Enforces
 * `estimates:write` and revalidates the estimate pages so the new status shows.
 */
export async function sendEstimateAction(
  estimateId: string,
): Promise<SendEstimateResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to send an estimate.' };
  if (!hasPermission(ctx.role, 'estimates:write')) {
    return { ok: false, error: 'You do not have permission to send estimates.' };
  }

  const repo = createEstimateRepository();
  const updated = await repo.sendEstimate(ctx.organizationId, estimateId);
  if (!updated) {
    return {
      ok: false,
      error:
        'This estimate could not be sent. It may have already been sent or no longer exists.',
    };
  }

  revalidatePath(`/app/${ctx.organizationSlug}/estimates`);
  revalidatePath(`/app/${ctx.organizationSlug}/estimates/${estimateId}`);
  return { ok: true };
}
