import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import type { AIMessage, AIProvider } from '@/server/providers/ai';
import type { StorageProvider } from '@/server/providers/storage';

import type { EstimatePhotoRecord, EstimateRepository } from './estimate-generation';

// ---------------------------------------------------------------------------
// Analysis schema & result types
// ---------------------------------------------------------------------------

export type DamageLevel = 'NONE' | 'LIGHT' | 'MODERATE' | 'SEVERE';

/**
 * Structured extraction schema passed to `AIProvider.completeWithSchema`. The
 * vision model inspects a job site photo and returns a conservative condition
 * assessment — damage level, concrete observations, and follow-up actions an
 * estimator should verify in person. It never quotes prices.
 */
export const photoAnalysisSchema = z.object({
  damageLevel: z.enum(['NONE', 'LIGHT', 'MODERATE', 'SEVERE']),
  observations: z.array(z.string()),
  recommendations: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

export type PhotoAIExtraction = z.infer<typeof photoAnalysisSchema>;

/**
 * Human-review banner attached to every stored analysis so the AI output is
 * never mistaken for a final, technician-verified diagnosis.
 */
export const HUMAN_REVIEW_LABEL = 'AI analysis — human review required';

/**
 * The shape persisted to `EstimatePhoto.aiAnalysis`: the raw AI extraction
 * plus a review label and the moment it was produced.
 */
export type PhotoAnalysisResult = PhotoAIExtraction & {
  label: string;
  analyzedAt: string;
};

/** Wrap a raw AI extraction with the human-review label and a timestamp. */
export function toStoredAnalysis(
  extraction: PhotoAIExtraction,
  analyzedAt: Date = new Date(),
): PhotoAnalysisResult {
  return { ...extraction, label: HUMAN_REVIEW_LABEL, analyzedAt: analyzedAt.toISOString() };
}

// ---------------------------------------------------------------------------
// Prompt construction
// ---------------------------------------------------------------------------

export const PHOTO_ANALYSIS_SYSTEM_PROMPT = [
  'You are a home services photo analysis assistant.',
  'Inspect job site photos and produce a structured condition assessment.',
  'Be concrete and conservative: report only what is clearly visible.',
  'Never quote prices or issue a final diagnosis — recommend human verification.',
  'Return only the JSON object matching the requested schema.',
].join(' ');

/**
 * Build the multimodal chat messages sent to the AI provider: a system
 * instruction plus a user turn that pairs the analysis instruction with the
 * photo (as a pre-signed URL the vision model can fetch). Exported so tests
 * can compute the exact prompt key the {@link TestAIProvider} is keyed by.
 */
export function buildPhotoAnalysisMessages(
  systemPrompt: string,
  imageUrl: string,
  jobDescription?: string,
): AIMessage[] {
  const instruction = [
    'Analyze the attached job site photo for a home services estimate.',
    jobDescription
      ? `Job context: ${jobDescription}`
      : 'No additional job context was provided.',
    'Assess the visible condition, list specific observations, and recommend follow-up actions an estimator should verify on site.',
    'Return only the JSON object matching the requested schema.',
  ].join('\n');
  return [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: [
        { type: 'text', text: instruction },
        { type: 'image', imageUrl, detail: 'auto' },
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export type PhotoFile = {
  buffer: Buffer;
  contentType: string;
  originalName: string;
};

export type PhotoAnalysisDeps = {
  ai: AIProvider;
  storage: StorageProvider;
  repo: EstimateRepository;
};

export type AnalyzePhotoInput = {
  imageUrl: string;
  jobDescription?: string;
};

export type IngestPhotoInput = {
  organizationId: string;
  estimateId: string;
  uploadedById: string;
  file: PhotoFile;
  jobDescription?: string;
};

/**
 * Run the vision model against a single photo URL and return its structured
 * condition assessment. Pure AI call — no persistence — so it can be reused
 * for re-analysis of an already-stored photo.
 */
export async function analyzePhoto(
  deps: PhotoAnalysisDeps,
  input: AnalyzePhotoInput,
): Promise<PhotoAIExtraction> {
  return deps.ai.completeWithSchema({
    schema: photoAnalysisSchema,
    messages: buildPhotoAnalysisMessages(
      PHOTO_ANALYSIS_SYSTEM_PROMPT,
      input.imageUrl,
      input.jobDescription,
    ),
    temperature: 0.1,
  });
}

function extFromName(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx).toLowerCase();
}

/**
 * Ingest a single owner-provided photo end to end:
 *   1. upload the file buffer to object storage under an estimate-scoped key;
 *   2. mint a pre-signed URL the vision model can fetch;
 *   3. create the `EstimatePhoto` record (analysis pending);
 *   4. run the vision analysis and persist the labeled result to
 *      `EstimatePhoto.aiAnalysis`.
 *
 * Returns the photo record with its completed analysis attached.
 */
export async function ingestAndAnalyzePhoto(
  deps: PhotoAnalysisDeps,
  input: IngestPhotoInput,
): Promise<EstimatePhotoRecord> {
  const storageKey = `estimates/${input.estimateId}/${randomUUID()}${extFromName(input.file.originalName)}`;

  await deps.storage.upload({
    key: storageKey,
    body: input.file.buffer,
    contentType: input.file.contentType,
    metadata: {
      'original-name': input.file.originalName,
      'estimate-id': input.estimateId,
    },
  });

  const imageUrl = await deps.storage.getSignedUrl(storageKey);

  const photo = await deps.repo.createEstimatePhoto({
    organizationId: input.organizationId,
    estimateId: input.estimateId,
    storageKey,
    originalName: input.file.originalName,
    contentType: input.file.contentType,
    sizeBytes: input.file.buffer.length,
    uploadedById: input.uploadedById,
  });

  const extraction = await analyzePhoto(deps, {
    imageUrl,
    jobDescription: input.jobDescription,
  });
  const stored = toStoredAnalysis(extraction);
  await deps.repo.updatePhotoAnalysis(photo.id, stored);

  return { ...photo, aiAnalysis: stored };
}
