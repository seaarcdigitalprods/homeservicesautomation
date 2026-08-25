import { describe, expect, it, vi } from 'vitest';

import { promptKey, TestAIProvider } from '@/server/providers/ai';
import type {
  StorageProvider,
  UploadParams,
  UploadResult,
} from '@/server/providers/storage';

import {
  applyLaborPricing,
  buildEstimateMessages,
  computeTotals,
  ESTIMATE_GENERATION_SYSTEM_PROMPT,
  estimateSchema,
  formatCurrency,
  generateEstimate,
  isEstimateRespondable,
  roundMoney,
  totalLaborHours,
  type CreateEstimateInput,
  type CreateEstimatePhotoInput,
  type EstimateAIResult,
  type EstimateDetail,
  type EstimateGenerationDeps,
  type EstimateLineItemCategory,
  type EstimateLineItemRecord,
  type EstimatePhotoRecord,
  type EstimateRecord,
  type EstimateRepository,
  type EstimateSettings,
  type EstimateSummary,
  type JobTemplateRecord,
  type PhotoAnalysisResult,
  type PublicEstimateView,
} from './estimate-generation';
import {
  buildPhotoAnalysisMessages,
  HUMAN_REVIEW_LABEL,
  PHOTO_ANALYSIS_SYSTEM_PROMPT,
  type PhotoAIExtraction,
} from './photo-analysis';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

const ORG_ID = '00000000-0000-0000-0000-000000000001';
const OWNER_ID = '00000000-0000-0000-0000-000000000002';
const ACCESS_TOKEN = '00000000-0000-0000-0000-0000000000aa';

function makeSettings(overrides: Partial<EstimateSettings> = {}): EstimateSettings {
  return {
    organizationId: ORG_ID,
    companyName: 'ABC Heating & Cooling',
    defaultLaborRate: 100,
    defaultMarkupPercent: 30,
    defaultTaxRate: 7.5,
    estimateValidityDays: 30,
    logoUrl: null,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<JobTemplateRecord> = {}): JobTemplateRecord {
  return {
    id: 'tpl-1',
    organizationId: ORG_ID,
    name: 'Mini-split install',
    category: 'HVAC',
    defaultItems: [
      { description: 'Installation labor', category: 'LABOR', quantity: 6 },
      { description: 'Mini-split unit', category: 'MATERIAL', quantity: 1 },
    ],
    estimatedHours: 6,
    ...overrides,
  };
}

function makeEstimateAIResult(
  overrides: Partial<EstimateAIResult> = {},
): EstimateAIResult {
  return {
    title: 'Mini-split installation',
    description: 'Install one 12,000 BTU wall-mounted mini-split system.',
    lineItems: [
      {
        description: 'Installation labor',
        category: 'LABOR',
        quantity: 7.5,
        unitPrice: 0,
        aiEvidence: 'Two technicians for install and commissioning.',
      },
      {
        description: 'Mitsubishi 12k BTU unit',
        category: 'MATERIAL',
        quantity: 1,
        unitPrice: 0,
        aiEvidence: 'Indoor and outdoor unit kit.',
      },
      {
        description: 'Permit & inspection',
        category: 'PERMIT',
        quantity: 1,
        unitPrice: 0,
        aiEvidence: 'Local jurisdiction requires a permit.',
      },
    ],
    estimatedHours: 7.5,
    notes: 'Confirm electrical capacity before install.',
    ...overrides,
  };
}

function makePhotoExtraction(
  overrides: Partial<PhotoAIExtraction> = {},
): PhotoAIExtraction {
  return {
    damageLevel: 'MODERATE',
    observations: ['Rust visible on the existing cabinet.'],
    recommendations: ['Verify unit dimensions before ordering the replacement.'],
    confidence: 0.8,
    ...overrides,
  };
}

/**
 * In-memory storage double. `getSignedUrl` returns a monotonic, key-agnostic
 * URL so tests can predict the exact image URL embedded in the vision prompt
 * (the real key carries a random UUID). `upload` records every call.
 */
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

/**
 * In-memory repository mirroring the persistence contract so the generation
 * flow (and the public approve/reject + owner list/get/send contracts) can be
 * exercised without a DB. Estimates are stored with the extra owner-view
 * metadata (createdAt, leadId, sentAt) the list/detail methods expose.
 */
type StoredEstimate = EstimateRecord & {
  createdAt: Date;
  leadId: string | null;
  customerId: string | null;
  sentAt: Date | null;
};

class FakeRepository implements EstimateRepository {
  settings = new Map<string, EstimateSettings>();
  templates = new Map<string, JobTemplateRecord>();
  estimates = new Map<string, StoredEstimate>();
  photos = new Map<string, EstimatePhotoRecord>();
  createEstimateCalls: CreateEstimateInput[] = [];
  photoAnalysisUpdates = new Map<string, PhotoAnalysisResult>();
  private counter = 0;

  async getSettings(organizationId: string): Promise<EstimateSettings | null> {
    return this.settings.get(organizationId) ?? null;
  }

  async getJobTemplate(
    organizationId: string,
    templateId: string,
  ): Promise<JobTemplateRecord | null> {
    const tpl = this.templates.get(templateId);
    return tpl && tpl.organizationId === organizationId ? tpl : null;
  }

  async createEstimate(input: CreateEstimateInput): Promise<EstimateRecord> {
    this.createEstimateCalls.push(input);
    const id = `estimate-${++this.counter}`;
    const lineItems: EstimateLineItemRecord[] = input.lineItems.map((item, index) => ({
      id: `line-${id}-${index}`,
      estimateId: id,
      description: item.description,
      category: item.category as EstimateLineItemCategory,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.total,
      sortOrder: item.sortOrder,
      aiGenerated: item.aiGenerated,
      aiEvidence: item.aiEvidence,
    }));
    const estimate: StoredEstimate = {
      id,
      organizationId: input.organizationId,
      status: 'DRAFT',
      title: input.title,
      description: input.description,
      notes: input.notes,
      laborTotal: input.laborTotal,
      materialsTotal: input.materialsTotal,
      markupPercent: input.markupPercent,
      discountAmount: input.discountAmount,
      taxRate: input.taxRate,
      subtotal: input.subtotal,
      total: input.total,
      accessToken: ACCESS_TOKEN,
      validUntil: input.validUntil,
      version: 1,
      aiModelVersion: input.aiModelVersion,
      rejectionReason: null,
      lineItems,
      photos: [],
      createdAt: new Date(),
      leadId: input.leadId ?? null,
      customerId: input.customerId ?? null,
      sentAt: null,
    };
    this.estimates.set(id, estimate);
    return estimate;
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
    const estimate = this.estimates.get(input.estimateId);
    if (estimate) {
      this.estimates.set(input.estimateId, {
        ...estimate,
        photos: [...estimate.photos, photo],
      });
    }
    return photo;
  }

  async updatePhotoAnalysis(
    photoId: string,
    analysis: PhotoAnalysisResult,
  ): Promise<void> {
    const photo = this.photos.get(photoId);
    if (photo) {
      this.photos.set(photoId, { ...photo, aiAnalysis: analysis });
      this.photoAnalysisUpdates.set(photoId, analysis);
      const estimate = this.estimates.get(photo.estimateId);
      if (estimate) {
        this.estimates.set(estimate.id, {
          ...estimate,
          photos: estimate.photos.map((p) =>
            p.id === photoId ? { ...p, aiAnalysis: analysis } : p,
          ),
        });
      }
    }
  }

  async findEstimateForPublicAccess(
    estimateId: string,
    accessToken: string,
  ): Promise<PublicEstimateView | null> {
    const estimate = this.estimates.get(estimateId);
    if (!estimate || estimate.accessToken !== accessToken) return null;
    const settings = this.settings.get(estimate.organizationId);
    return {
      estimate,
      company: { name: settings?.companyName ?? '', logoUrl: settings?.logoUrl ?? null },
    };
  }

  async approveEstimate(
    estimateId: string,
    accessToken: string,
  ): Promise<EstimateRecord | null> {
    const estimate = this.estimates.get(estimateId);
    if (!estimate || estimate.accessToken !== accessToken) return null;
    if (!isEstimateRespondable(estimate.status)) return null;
    const updated: StoredEstimate = { ...estimate, status: 'APPROVED' };
    this.estimates.set(estimateId, updated);
    return updated;
  }

  async rejectEstimate(
    estimateId: string,
    accessToken: string,
    reason: string,
  ): Promise<EstimateRecord | null> {
    const estimate = this.estimates.get(estimateId);
    if (!estimate || estimate.accessToken !== accessToken) return null;
    if (!isEstimateRespondable(estimate.status)) return null;
    if (reason.trim().length === 0) return null;
    const updated: StoredEstimate = {
      ...estimate,
      status: 'REJECTED',
      rejectionReason: reason,
    };
    this.estimates.set(estimateId, updated);
    return updated;
  }

  async listEstimates(organizationId: string): Promise<EstimateSummary[]> {
    return [...this.estimates.values()]
      .filter((e) => e.organizationId === organizationId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((e) => ({
        id: e.id,
        status: e.status,
        title: e.title,
        total: e.total,
        version: e.version,
        createdAt: e.createdAt,
        customerName: null,
      }));
  }

  async getEstimate(
    organizationId: string,
    estimateId: string,
  ): Promise<EstimateDetail | null> {
    const estimate = this.estimates.get(estimateId);
    if (!estimate || estimate.organizationId !== organizationId) return null;
    return {
      ...estimate,
      customer: null,
      leadId: estimate.leadId,
      sentAt: estimate.sentAt,
      createdAt: estimate.createdAt,
    };
  }

  async listJobTemplates(organizationId: string): Promise<JobTemplateRecord[]> {
    return [...this.templates.values()]
      .filter((t) => t.organizationId === organizationId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async sendEstimate(
    organizationId: string,
    estimateId: string,
  ): Promise<EstimateRecord | null> {
    const estimate = this.estimates.get(estimateId);
    if (!estimate || estimate.organizationId !== organizationId) return null;
    if (estimate.status !== 'DRAFT') return null;
    const updated: StoredEstimate = { ...estimate, status: 'SENT', sentAt: new Date() };
    this.estimates.set(estimateId, updated);
    return updated;
  }
}

function makeDeps(repo: FakeRepository): {
  deps: EstimateGenerationDeps;
  ai: TestAIProvider;
  storage: FakeStorage;
} {
  const ai = new TestAIProvider();
  const storage = new FakeStorage();
  const deps: EstimateGenerationDeps = { ai, storage, repo };
  repo.settings.set(ORG_ID, makeSettings());
  return { deps, ai, storage };
}

/** Register a canned estimate extraction for the exact prompt the service sends. */
function registerEstimateResponse(
  ai: TestAIProvider,
  jobDescription: string,
  template: JobTemplateRecord | null,
  companyName: string,
  result: EstimateAIResult,
): void {
  const key = promptKey(
    buildEstimateMessages(
      ESTIMATE_GENERATION_SYSTEM_PROMPT,
      jobDescription,
      template,
      companyName,
    ),
  );
  ai.setResponse(key, { content: JSON.stringify(result) });
}

/** Register a canned photo analysis for the nth photo's signed URL. */
function registerPhotoResponse(
  ai: TestAIProvider,
  signedUrl: string,
  jobDescription: string,
  extraction: PhotoAIExtraction,
): void {
  const key = promptKey(
    buildPhotoAnalysisMessages(PHOTO_ANALYSIS_SYSTEM_PROMPT, signedUrl, jobDescription),
  );
  ai.setResponse(key, { content: JSON.stringify(extraction) });
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

describe('estimate generation helpers', () => {
  it('rounds to cents without floating-point drift', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(750 * 0.075)).toBe(56.25);
    expect(roundMoney(2.345)).toBe(2.35);
  });

  it('formats USD currency', () => {
    expect(formatCurrency(806.25)).toBe('$806.25');
    expect(formatCurrency(0)).toBe('$0.00');
  });

  it('parses a valid estimate through the schema', () => {
    const parsed = estimateSchema.parse(makeEstimateAIResult());
    expect(parsed.title).toBe('Mini-split installation');
    expect(parsed.lineItems).toHaveLength(3);
    expect(parsed.estimatedHours).toBe(7.5);
  });

  it('applies the org labor rate to LABOR items and flags unpriced items', () => {
    const items = applyLaborPricing(makeEstimateAIResult().lineItems, 100);
    const labor = items.find((i) => i.category === 'LABOR')!;
    expect(labor.unitPrice).toBe(100);
    expect(labor.total).toBe(750);
    expect(labor.aiEvidence).toBe('Two technicians for install and commissioning.');

    const material = items.find((i) => i.category === 'MATERIAL')!;
    expect(material.unitPrice).toBe(0);
    expect(material.total).toBe(0);
    expect(material.aiEvidence).toContain('Needs pricing review');
    expect(material.aiEvidence).toContain('Indoor and outdoor unit kit.');
  });

  it('flags unpriced items with a bare label when the AI gives no evidence', () => {
    const items = applyLaborPricing(
      [
        {
          description: 'Disposal fee',
          category: 'OTHER',
          quantity: 1,
          unitPrice: 0,
          aiEvidence: ' ',
        },
      ],
      100,
    );
    expect(items[0]?.aiEvidence).toBe('Needs pricing review.');
  });

  it('computes totals with markup on materials and tax on the pre-tax subtotal', () => {
    const items = applyLaborPricing(
      [
        {
          description: 'Labor',
          category: 'LABOR',
          quantity: 8,
          unitPrice: 0,
          aiEvidence: 'hours',
        },
        {
          description: 'Parts',
          category: 'MATERIAL',
          quantity: 1,
          unitPrice: 0,
          aiEvidence: 'kit',
        },
      ],
      100,
    );
    // Override the material total directly to exercise markup.
    const withPrice = items.map((i) =>
      i.category === 'MATERIAL' ? { ...i, unitPrice: 200, total: 200 } : i,
    );
    const totals = computeTotals(withPrice, 30, 0, 7.5);
    expect(totals.laborTotal).toBe(800);
    expect(totals.materialsTotal).toBe(200);
    expect(totals.markupAmount).toBe(60); // 30% of 200
    expect(totals.subtotal).toBe(1060); // 800 + 200 + 60
    expect(totals.taxAmount).toBe(79.5); // 7.5% of 1060
    expect(totals.total).toBe(1139.5);
  });

  it('Phase 1 totals collapse to labor + tax when materials are unpriced', () => {
    const items = applyLaborPricing(makeEstimateAIResult().lineItems, 100);
    const totals = computeTotals(items, 30, 0, 7.5);
    expect(totals.laborTotal).toBe(750);
    expect(totals.materialsTotal).toBe(0);
    expect(totals.markupAmount).toBe(0);
    expect(totals.subtotal).toBe(750);
    expect(totals.taxAmount).toBe(56.25);
    expect(totals.total).toBe(806.25);
  });

  it('sums labor hours across LABOR line items', () => {
    const items = applyLaborPricing(makeEstimateAIResult().lineItems, 100);
    expect(totalLaborHours(items)).toBe(7.5);
  });

  it('includes the template default items in the prompt when a template is selected', () => {
    const template = makeTemplate();
    const messages = buildEstimateMessages(
      ESTIMATE_GENERATION_SYSTEM_PROMPT,
      'install a mini split',
      template,
      'ABC Heating & Cooling',
    );
    const userContent = messages[1]!.content as string;
    expect(userContent).toContain('Mini-split install');
    expect(userContent).toContain('Installation labor');
    expect(userContent).toContain('Mini-split unit');
    expect(userContent).toContain('Template estimated-hours guideline: 6');
  });

  it('omits the template section when no template is selected', () => {
    const messages = buildEstimateMessages(
      ESTIMATE_GENERATION_SYSTEM_PROMPT,
      'install a mini split',
      null,
      'ABC Heating & Cooling',
    );
    const userContent = messages[1]!.content as string;
    expect(userContent).not.toContain('job template');
  });

  it('treats only DRAFT/SENT/VIEWED as respondable', () => {
    expect(isEstimateRespondable('DRAFT')).toBe(true);
    expect(isEstimateRespondable('SENT')).toBe(true);
    expect(isEstimateRespondable('VIEWED')).toBe(true);
    expect(isEstimateRespondable('APPROVED')).toBe(false);
    expect(isEstimateRespondable('REJECTED')).toBe(false);
    expect(isEstimateRespondable('EXPIRED')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// generateEstimate
// ---------------------------------------------------------------------------

describe('generateEstimate', () => {
  it('generates a DRAFT v1 estimate with labor priced and materials flagged', async () => {
    const repo = new FakeRepository();
    const { deps, ai } = makeDeps(repo);
    const jobDescription = 'Install a 12k BTU mini-split in the master bedroom.';
    registerEstimateResponse(
      ai,
      jobDescription,
      null,
      'ABC Heating & Cooling',
      makeEstimateAIResult(),
    );

    const estimate = await generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription,
      aiModelVersion: 'gpt-4o-test',
    });

    expect(estimate.status).toBe('DRAFT');
    expect(estimate.version).toBe(1);
    expect(estimate.title).toBe('Mini-split installation');
    expect(estimate.aiModelVersion).toBe('gpt-4o-test');
    expect(estimate.laborTotal).toBe(750);
    expect(estimate.materialsTotal).toBe(0);
    expect(estimate.subtotal).toBe(750);
    expect(estimate.taxRate).toBe(7.5);
    expect(estimate.total).toBe(806.25);
    expect(estimate.markupPercent).toBe(30);

    const labor = estimate.lineItems.find((i) => i.category === 'LABOR')!;
    expect(labor.unitPrice).toBe(100);
    expect(labor.total).toBe(750);
    expect(labor.aiGenerated).toBe(true);

    const material = estimate.lineItems.find((i) => i.category === 'MATERIAL')!;
    expect(material.unitPrice).toBe(0);
    expect(material.aiEvidence).toContain('Needs pricing review');

    expect(estimate.notes).toContain('Estimated labor hours: 7.5');
    expect(estimate.notes).toContain('Confirm electrical capacity');
    expect(estimate.validUntil).not.toBeNull();
    expect(repo.createEstimateCalls).toHaveLength(1);
    expect(repo.createEstimateCalls[0]?.lineItems).toHaveLength(3);
  });

  it('throws when organization settings are not configured', async () => {
    const repo = new FakeRepository(); // no settings registered
    const { deps, ai } = makeDeps(repo);
    repo.settings.clear();
    const spy = vi.spyOn(ai, 'completeWithSchema');

    await expect(
      generateEstimate(deps, {
        organizationId: ORG_ID,
        createdById: OWNER_ID,
        jobDescription: 'Fix my AC',
      }),
    ).rejects.toThrow(/organization settings/);
    // AI must not be called when settings are missing.
    expect(spy).not.toHaveBeenCalled();
    expect(repo.createEstimateCalls).toHaveLength(0);
  });

  it('seeds the AI prompt with the selected template default items', async () => {
    const repo = new FakeRepository();
    const { deps, ai } = makeDeps(repo);
    const template = makeTemplate();
    repo.templates.set(template.id, template);
    const jobDescription = 'Install a mini-split system.';
    registerEstimateResponse(
      ai,
      jobDescription,
      template,
      'ABC Heating & Cooling',
      makeEstimateAIResult(),
    );

    const spy = vi.spyOn(ai, 'completeWithSchema');

    await generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription,
      templateId: template.id,
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const userContent = spy.mock.calls[0]![0].messages[1]!.content as string;
    expect(userContent).toContain('Mini-split install');
    expect(userContent).toContain('Installation labor');
  });

  it('ingests photos: uploads to storage, creates EstimatePhoto, stores labeled AI analysis', async () => {
    const repo = new FakeRepository();
    const { deps, ai, storage } = makeDeps(repo);
    const jobDescription = 'Replace a through-wall AC unit.';
    registerEstimateResponse(
      ai,
      jobDescription,
      null,
      'ABC Heating & Cooling',
      makeEstimateAIResult(),
    );
    // The first photo's signed URL is signed-1 (FakeStorage counter).
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-1?expires=900',
      jobDescription,
      makePhotoExtraction(),
    );

    const buffer = Buffer.from('fake-jpeg-bytes');
    const estimate = await generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription,
      photos: [{ buffer, contentType: 'image/jpeg', originalName: 'wall-unit.jpg' }],
    });

    expect(estimate.photos).toHaveLength(1);
    const photo = estimate.photos[0]!;
    expect(photo.contentType).toBe('image/jpeg');
    expect(photo.sizeBytes).toBe(buffer.length);
    expect(photo.storageKey).toContain(`estimates/${estimate.id}/`);
    expect(photo.storageKey).toMatch(/\.jpg$/);

    expect(storage.uploads).toHaveLength(1);
    expect(storage.uploads[0]?.contentType).toBe('image/jpeg');

    const stored = repo.photoAnalysisUpdates.get(photo.id);
    expect(stored).toBeDefined();
    expect(stored?.label).toBe(HUMAN_REVIEW_LABEL);
    expect(stored?.damageLevel).toBe('MODERATE');
    expect(stored?.analyzedAt).toBeTruthy();
    expect(photo.aiAnalysis?.label).toBe(HUMAN_REVIEW_LABEL);
  });

  it('analyzes multiple photos with their own signed URLs', async () => {
    const repo = new FakeRepository();
    const { deps, ai } = makeDeps(repo);
    const jobDescription = 'Inspect furnace and water heater.';
    registerEstimateResponse(
      ai,
      jobDescription,
      null,
      'ABC Heating & Cooling',
      makeEstimateAIResult(),
    );
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-1?expires=900',
      jobDescription,
      makePhotoExtraction({ damageLevel: 'LIGHT' }),
    );
    registerPhotoResponse(
      ai,
      'https://test-bucket.s3.local/signed-2?expires=900',
      jobDescription,
      makePhotoExtraction({ damageLevel: 'SEVERE' }),
    );

    const estimate = await generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription,
      photos: [
        {
          buffer: Buffer.from('a'),
          contentType: 'image/png',
          originalName: 'furnace.png',
        },
        {
          buffer: Buffer.from('b'),
          contentType: 'image/jpeg',
          originalName: 'heater.jpeg',
        },
      ],
    });

    expect(estimate.photos).toHaveLength(2);
    expect(estimate.photos[0]?.aiAnalysis?.damageLevel).toBe('LIGHT');
    expect(estimate.photos[1]?.aiAnalysis?.damageLevel).toBe('SEVERE');
  });

  it('returns the public access token on the created estimate', async () => {
    const repo = new FakeRepository();
    const { deps, ai } = makeDeps(repo);
    const jobDescription = 'Tune up the AC.';
    registerEstimateResponse(
      ai,
      jobDescription,
      null,
      'ABC Heating & Cooling',
      makeEstimateAIResult(),
    );

    const estimate = await generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription,
    });

    expect(estimate.accessToken).toBe(ACCESS_TOKEN);
    const view = await repo.findEstimateForPublicAccess(
      estimate.id,
      estimate.accessToken,
    );
    expect(view?.estimate.id).toBe(estimate.id);
    expect(view?.company.name).toBe('ABC Heating & Cooling');
  });
});

// ---------------------------------------------------------------------------
// Owner-facing repository contract (list / get / templates / send)
// ---------------------------------------------------------------------------

describe('estimate repository owner contract', () => {
  const OTHER_ORG_ID = '00000000-0000-0000-0000-000000000099';

  async function seedEstimate(
    repo: FakeRepository,
    title: string,
  ): Promise<EstimateRecord> {
    const ai = new TestAIProvider();
    const storage = new FakeStorage();
    const deps: EstimateGenerationDeps = { ai, storage, repo };
    repo.settings.set(ORG_ID, makeSettings());
    registerEstimateResponse(
      ai,
      title,
      null,
      'ABC Heating & Cooling',
      makeEstimateAIResult({ title }),
    );
    return generateEstimate(deps, {
      organizationId: ORG_ID,
      createdById: OWNER_ID,
      jobDescription: title,
    });
  }

  it('listEstimates returns the org estimates newest first and is tenant-scoped', async () => {
    const repo = new FakeRepository();
    const first = await seedEstimate(repo, 'Mini-split install');
    // Force a later createdAt so ordering is deterministic.
    repo.estimates.set(first.id, {
      ...repo.estimates.get(first.id)!,
      createdAt: new Date('2026-01-01'),
    });
    const second = await seedEstimate(repo, 'Furnace tune-up');
    repo.estimates.set(second.id, {
      ...repo.estimates.get(second.id)!,
      createdAt: new Date('2026-02-01'),
    });

    const list = await repo.listEstimates(ORG_ID);
    expect(list).toHaveLength(2);
    expect(list[0]?.id).toBe(second.id);
    expect(list[1]?.id).toBe(first.id);
    expect(list[0]?.title).toBe('Furnace tune-up');
    expect(list[0]?.total).toBe(second.total);
    expect(list[0]?.status).toBe('DRAFT');

    expect(await repo.listEstimates(OTHER_ORG_ID)).toEqual([]);
  });

  it('getEstimate returns the full detail scoped to the org and null otherwise', async () => {
    const repo = new FakeRepository();
    const estimate = await seedEstimate(repo, 'Water heater swap');

    const detail = await repo.getEstimate(ORG_ID, estimate.id);
    expect(detail?.id).toBe(estimate.id);
    expect(detail?.lineItems).toHaveLength(3);
    expect(detail?.createdAt).toBeInstanceOf(Date);
    expect(detail?.sentAt).toBeNull();
    expect(detail?.customer).toBeNull();

    expect(await repo.getEstimate(OTHER_ORG_ID, estimate.id)).toBeNull();
    expect(await repo.getEstimate(ORG_ID, 'does-not-exist')).toBeNull();
  });

  it('listJobTemplates returns active templates for the org, sorted by name', async () => {
    const repo = new FakeRepository();
    const hvac = makeTemplate({ id: 'tpl-hvac', name: 'HVAC install', category: 'HVAC' });
    const plumbing = makeTemplate({
      id: 'tpl-plumb',
      name: 'AC tune-up',
      category: 'HVAC',
    });
    repo.templates.set(hvac.id, hvac);
    repo.templates.set(plumbing.id, plumbing);

    const templates = await repo.listJobTemplates(ORG_ID);
    expect(templates).toHaveLength(2);
    expect(templates[0]?.name).toBe('AC tune-up');
    expect(templates[1]?.name).toBe('HVAC install');
    expect(await repo.listJobTemplates(OTHER_ORG_ID)).toEqual([]);
  });

  it('sendEstimate transitions a DRAFT to SENT with a sentAt timestamp', async () => {
    const repo = new FakeRepository();
    const estimate = await seedEstimate(repo, 'Duct cleaning');

    const sent = await repo.sendEstimate(ORG_ID, estimate.id);
    expect(sent?.status).toBe('SENT');
    expect(sent?.accessToken).toBe(estimate.accessToken);

    const detail = await repo.getEstimate(ORG_ID, estimate.id);
    expect(detail?.status).toBe('SENT');
    expect(detail?.sentAt).toBeInstanceOf(Date);
  });

  it('sendEstimate is a no-op for a non-DRAFT estimate or another org', async () => {
    const repo = new FakeRepository();
    const estimate = await seedEstimate(repo, 'Dryer vent clean');
    await repo.sendEstimate(ORG_ID, estimate.id); // now SENT

    expect(await repo.sendEstimate(ORG_ID, estimate.id)).toBeNull();
    expect(await repo.sendEstimate(OTHER_ORG_ID, estimate.id)).toBeNull();
  });
});
