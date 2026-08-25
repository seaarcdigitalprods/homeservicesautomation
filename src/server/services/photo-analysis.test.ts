import { describe, expect, it, vi } from 'vitest';

import { promptKey, TestAIProvider } from '@/server/providers/ai';
import type {
  StorageProvider,
  UploadParams,
  UploadResult,
} from '@/server/providers/storage';

import {
  analyzePhoto,
  buildPhotoAnalysisMessages,
  HUMAN_REVIEW_LABEL,
  ingestAndAnalyzePhoto,
  photoAnalysisSchema,
  PHOTO_ANALYSIS_SYSTEM_PROMPT,
  toStoredAnalysis,
  type PhotoAIExtraction,
  type PhotoAnalysisDeps,
} from './photo-analysis';
import type {
  CreateEstimateInput,
  CreateEstimatePhotoInput,
  EstimateDetail,
  EstimatePhotoRecord,
  EstimateRecord,
  EstimateRepository,
  EstimateSettings,
  EstimateSummary,
  JobTemplateRecord,
  PhotoAnalysisResult,
  PublicEstimateView,
} from './estimate-generation';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

const ORG_ID = '00000000-0000-0000-0000-000000000001';
const ESTIMATE_ID = 'estimate-1';
const UPLOADER_ID = '00000000-0000-0000-0000-000000000002';

function makeExtraction(overrides: Partial<PhotoAIExtraction> = {}): PhotoAIExtraction {
  return {
    damageLevel: 'MODERATE',
    observations: ['Rust visible on the existing cabinet.'],
    recommendations: ['Verify unit dimensions before ordering the replacement.'],
    confidence: 0.8,
    ...overrides,
  };
}

/** Key-agnostic signed URLs so tests can predict the vision-prompt image URL. */
class FakeStorage implements StorageProvider {
  uploads: Array<{ key: string; contentType?: string; size: number }> = [];
  private signedCounter = 0;

  async upload(params: UploadParams): Promise<UploadResult> {
    const size =
      typeof params.body === 'string'
        ? Buffer.byteLength(params.body)
        : (params.body as Buffer).length;
    this.uploads.push({ key: params.key, contentType: params.contentType, size });
    return { key: params.key, url: `s3://test-bucket/${params.key}` };
  }

  async getSignedUrl(_key: string, _expiresInSeconds = 900): Promise<string> {
    return `https://test-bucket.s3.local/signed-${++this.signedCounter}?expires=900`;
  }

  async delete(_key: string): Promise<void> {}
}

/** Repository double that only implements the photo lifecycle methods. */
class FakePhotoRepository implements EstimateRepository {
  photos = new Map<string, EstimatePhotoRecord>();
  analysisUpdates = new Map<string, PhotoAnalysisResult>();
  private counter = 0;

  async getSettings(): Promise<EstimateSettings | null> {
    return null;
  }
  async getJobTemplate(): Promise<JobTemplateRecord | null> {
    return null;
  }
  async createEstimate(_input: CreateEstimateInput): Promise<EstimateRecord> {
    throw new Error('createEstimate not used by photo-analysis tests');
  }
  async createEstimatePhoto(
    input: CreateEstimatePhotoInput,
  ): Promise<EstimatePhotoRecord> {
    const id = `photo-${++this.counter}`;
    const photo: EstimatePhotoRecord = {
      id,
      estimateId: input.estimateId,
      storageKey: input.storageKey,
      originalName: input.originalName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      aiAnalysis: null,
    };
    this.photos.set(id, photo);
    return photo;
  }
  async updatePhotoAnalysis(
    photoId: string,
    analysis: PhotoAnalysisResult,
  ): Promise<void> {
    const photo = this.photos.get(photoId);
    if (photo) {
      this.photos.set(photoId, { ...photo, aiAnalysis: analysis });
      this.analysisUpdates.set(photoId, analysis);
    }
  }
  async findEstimateForPublicAccess(): Promise<PublicEstimateView | null> {
    return null;
  }
  async approveEstimate(): Promise<EstimateRecord | null> {
    return null;
  }
  async rejectEstimate(): Promise<EstimateRecord | null> {
    return null;
  }
  async listEstimates(): Promise<EstimateSummary[]> {
    return [];
  }
  async getEstimate(): Promise<EstimateDetail | null> {
    return null;
  }
  async listJobTemplates(): Promise<JobTemplateRecord[]> {
    return [];
  }
  async sendEstimate(): Promise<EstimateRecord | null> {
    return null;
  }
}

function makeDeps(): {
  deps: PhotoAnalysisDeps;
  ai: TestAIProvider;
  storage: FakeStorage;
  repo: FakePhotoRepository;
} {
  const ai = new TestAIProvider();
  const storage = new FakeStorage();
  const repo = new FakePhotoRepository();
  return { deps: { ai, storage, repo }, ai, storage, repo };
}

function registerPhotoResponse(
  ai: TestAIProvider,
  imageUrl: string,
  jobDescription: string | undefined,
  extraction: PhotoAIExtraction,
): void {
  const key = promptKey(
    buildPhotoAnalysisMessages(PHOTO_ANALYSIS_SYSTEM_PROMPT, imageUrl, jobDescription),
  );
  ai.setResponse(key, { content: JSON.stringify(extraction) });
}

// ---------------------------------------------------------------------------
// Schema & helpers
// ---------------------------------------------------------------------------

describe('photo analysis helpers', () => {
  it('parses a valid extraction through the schema', () => {
    const parsed = photoAnalysisSchema.parse(makeExtraction());
    expect(parsed.damageLevel).toBe('MODERATE');
    expect(parsed.confidence).toBe(0.8);
    expect(parsed.observations).toHaveLength(1);
  });

  it('rejects an invalid damage level and out-of-range confidence', () => {
    expect(() =>
      photoAnalysisSchema.parse({ ...makeExtraction(), damageLevel: 'CATASTROPHIC' }),
    ).toThrow();
    expect(() =>
      photoAnalysisSchema.parse({ ...makeExtraction(), confidence: 1.5 }),
    ).toThrow();
  });

  it('wraps an extraction with the human-review label and an ISO timestamp', () => {
    const at = new Date('2026-01-15T12:00:00Z');
    const stored = toStoredAnalysis(makeExtraction(), at);
    expect(stored.label).toBe(HUMAN_REVIEW_LABEL);
    expect(stored.analyzedAt).toBe('2026-01-15T12:00:00.000Z');
    expect(stored.damageLevel).toBe('MODERATE');
    expect(stored.observations).toHaveLength(1);
  });

  it('builds a multimodal user turn pairing the instruction with the image', () => {
    const messages = buildPhotoAnalysisMessages(
      PHOTO_ANALYSIS_SYSTEM_PROMPT,
      'https://example.test/photo.jpg',
      'Replace a through-wall AC.',
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]!.role).toBe('system');
    expect(messages[1]!.role).toBe('user');

    const parts = messages[1]!.content;
    expect(Array.isArray(parts)).toBe(true);
    const arr = parts as Array<{ type: string; text?: string; imageUrl?: string }>;
    expect(
      arr.some(
        (p) => p.type === 'text' && p.text?.includes('Replace a through-wall AC.'),
      ),
    ).toBe(true);
    expect(
      arr.some(
        (p) => p.type === 'image' && p.imageUrl === 'https://example.test/photo.jpg',
      ),
    ).toBe(true);
  });

  it('notes when no job context is provided', () => {
    const messages = buildPhotoAnalysisMessages(
      PHOTO_ANALYSIS_SYSTEM_PROMPT,
      'https://example.test/photo.jpg',
    );
    const arr = messages[1]!.content as Array<{ type: string; text?: string }>;
    expect(arr.find((p) => p.type === 'text')?.text).toContain(
      'No additional job context',
    );
  });
});

// ---------------------------------------------------------------------------
// analyzePhoto
// ---------------------------------------------------------------------------

describe('analyzePhoto', () => {
  it('returns the structured condition assessment for a photo URL', async () => {
    const { deps, ai } = makeDeps();
    const imageUrl = 'https://example.test/photo.jpg';
    registerPhotoResponse(
      ai,
      imageUrl,
      undefined,
      makeExtraction({ damageLevel: 'SEVERE' }),
    );

    const result = await analyzePhoto(deps, { imageUrl });

    expect(result.damageLevel).toBe('SEVERE');
    expect(result.confidence).toBe(0.8);
  });

  it('passes the job description into the vision prompt', async () => {
    const { deps, ai } = makeDeps();
    const imageUrl = 'https://example.test/photo.jpg';
    registerPhotoResponse(ai, imageUrl, 'Replace a through-wall AC.', makeExtraction());
    const spy = vi.spyOn(ai, 'completeWithSchema');

    await analyzePhoto(deps, { imageUrl, jobDescription: 'Replace a through-wall AC.' });

    const userParts = spy.mock.calls[0]![0].messages[1]!.content as Array<{
      type: string;
      text?: string;
    }>;
    expect(userParts.find((p) => p.type === 'text')?.text).toContain(
      'Replace a through-wall AC.',
    );
  });
});

// ---------------------------------------------------------------------------
// ingestAndAnalyzePhoto
// ---------------------------------------------------------------------------

describe('ingestAndAnalyzePhoto', () => {
  it('uploads, creates the EstimatePhoto, and stores the labeled AI analysis', async () => {
    const { deps, ai, storage, repo } = makeDeps();
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-1?expires=900',
      'Replace a through-wall AC.',
      makeExtraction({ damageLevel: 'MODERATE' }),
    );

    const buffer = Buffer.from('fake-jpeg-bytes');
    const photo = await ingestAndAnalyzePhoto(deps, {
      organizationId: ORG_ID,
      estimateId: ESTIMATE_ID,
      uploadedById: UPLOADER_ID,
      file: { buffer, contentType: 'image/jpeg', originalName: 'wall-unit.jpg' },
      jobDescription: 'Replace a through-wall AC.',
    });

    // Uploaded to storage under an estimate-scoped key preserving the extension.
    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]?.contentType).toBe('image/jpeg');
    expect(storage.uploads[0]?.key).toContain(`estimates/${ESTIMATE_ID}/`);
    expect(storage.uploads[0]?.key).toMatch(/\.jpg$/);

    // EstimatePhoto record carries the file metadata.
    expect(photo.contentType).toBe('image/jpeg');
    expect(photo.sizeBytes).toBe(buffer.length);
    expect(photo.originalName).toBe('wall-unit.jpg');

    // Analysis was persisted with the human-review label.
    const stored = repo.analysisUpdates.get(photo.id);
    expect(stored).toBeDefined();
    expect(stored?.label).toBe(HUMAN_REVIEW_LABEL);
    expect(stored?.damageLevel).toBe('MODERATE');
    expect(stored?.analyzedAt).toBeTruthy();
    expect(photo.aiAnalysis?.label).toBe(HUMAN_REVIEW_LABEL);
    expect(photo.aiAnalysis?.observations).toHaveLength(1);
  });

  it('preserves non-jpg extensions in the storage key', async () => {
    const { deps, ai, storage } = makeDeps();
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-1?expires=900',
      undefined,
      makeExtraction(),
    );

    await ingestAndAnalyzePhoto(deps, {
      organizationId: ORG_ID,
      estimateId: ESTIMATE_ID,
      uploadedById: UPLOADER_ID,
      file: {
        buffer: Buffer.from('png'),
        contentType: 'image/png',
        originalName: 'panel.PNG',
      },
    });

    expect(storage.uploads[0]?.key).toMatch(/\.png$/);
  });

  it('handles filenames without an extension', async () => {
    const { deps, ai, storage } = makeDeps();
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-1?expires=900',
      undefined,
      makeExtraction(),
    );

    await ingestAndAnalyzePhoto(deps, {
      organizationId: ORG_ID,
      estimateId: ESTIMATE_ID,
      uploadedById: UPLOADER_ID,
      file: {
        buffer: Buffer.from('img'),
        contentType: 'image/jpeg',
        originalName: 'sitephoto',
      },
    });

    expect(storage.uploads[0]?.key).not.toMatch(/\.[a-z]+$/);
  });

  it('propagates AI analysis failures', async () => {
    const { deps } = makeDeps(); // no canned response registered -> '{}' -> parse throws

    await expect(
      ingestAndAnalyzePhoto(deps, {
        organizationId: ORG_ID,
        estimateId: ESTIMATE_ID,
        uploadedById: UPLOADER_ID,
        file: {
          buffer: Buffer.from('img'),
          contentType: 'image/jpeg',
          originalName: 'x.jpg',
        },
      }),
    ).rejects.toThrow();
  });
});
