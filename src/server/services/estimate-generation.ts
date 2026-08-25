import { z } from 'zod';

import type { AIMessage, AIProvider } from '@/server/providers/ai';
import type { EstimateStatus } from '@/generated/prisma/enums';
import type { StorageProvider } from '@/server/providers/storage';

import {
  ingestAndAnalyzePhoto,
  type PhotoAnalysisResult,
  type PhotoFile,
} from './photo-analysis';

export type { EstimateStatus } from '@/generated/prisma/enums';
export type { PhotoAnalysisResult, PhotoFile } from './photo-analysis';

// ---------------------------------------------------------------------------
// AI extraction schema
// ---------------------------------------------------------------------------

export type EstimateLineItemCategory =
  'LABOR' | 'MATERIAL' | 'EQUIPMENT' | 'PERMIT' | 'OTHER';

/**
 * Structured extraction schema passed to `AIProvider.completeWithSchema`. The
 * model turns a job description (plus an optional template) into a titled
 * estimate with line items. Labor quantity is expressed in hours; the system
 * applies the organization's labor rate, so the model is told to leave labor
 * `unitPrice` at 0. Materials/equipment/permits carry no Phase 1 price and are
 * flagged for owner review downstream.
 */
export const estimateSchema = z.object({
  title: z.string(),
  description: z.string(),
  lineItems: z.array(
    z.object({
      description: z.string(),
      category: z.enum(['LABOR', 'MATERIAL', 'EQUIPMENT', 'PERMIT', 'OTHER']),
      quantity: z.number().positive(),
      unitPrice: z.number().nonnegative(),
      aiEvidence: z.string(),
    }),
  ),
  estimatedHours: z.number().positive(),
  notes: z.string(),
});

export type EstimateAIResult = z.infer<typeof estimateSchema>;

// ---------------------------------------------------------------------------
// Persistence boundary
// ---------------------------------------------------------------------------

/**
 * Organization settings snapshot the generation service needs. Money fields are
 * numbers at the service boundary; the Prisma repository converts to/from
 * `Decimal` at the persistence edge (mirrors the lead-screening record pattern).
 */
export type EstimateSettings = {
  organizationId: string;
  companyName: string;
  defaultLaborRate: number;
  defaultMarkupPercent: number;
  defaultTaxRate: number;
  estimateValidityDays: number;
  logoUrl: string | null;
};

export type JobTemplateDefaultItem = {
  description: string;
  category: EstimateLineItemCategory;
  quantity: number;
};

export type JobTemplateRecord = {
  id: string;
  organizationId: string;
  name: string;
  category: string;
  defaultItems: JobTemplateDefaultItem[];
  estimatedHours: number | null;
};

export type EstimateLineItemRecord = {
  id: string;
  estimateId: string;
  description: string;
  category: EstimateLineItemCategory;
  quantity: number;
  unitPrice: number;
  total: number;
  sortOrder: number;
  aiGenerated: boolean;
  aiEvidence: string | null;
};

export type EstimatePhotoRecord = {
  id: string;
  estimateId: string;
  storageKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  aiAnalysis: PhotoAnalysisResult | null;
};

export type EstimateRecord = {
  id: string;
  organizationId: string;
  status: EstimateStatus;
  title: string;
  description: string | null;
  notes: string | null;
  laborTotal: number;
  materialsTotal: number;
  markupPercent: number;
  discountAmount: number;
  taxRate: number;
  subtotal: number;
  total: number;
  accessToken: string;
  validUntil: Date | null;
  version: number;
  aiModelVersion: string | null;
  rejectionReason: string | null;
  lineItems: EstimateLineItemRecord[];
  photos: EstimatePhotoRecord[];
};

export type EstimateCompanyBranding = {
  name: string;
  logoUrl: string | null;
};

/** Estimate plus organization branding, resolved for the no-auth public view. */
export type PublicEstimateView = {
  estimate: EstimateRecord;
  company: EstimateCompanyBranding;
};

/**
 * Customer contact snapshot shown on the owner-facing estimate builder. Sourced
 * from the linked `Customer` when present, otherwise from the originating
 * `Lead`. `null` for estimates created from scratch (no customer/lead link).
 */
export type EstimateCustomerSummary = {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
};

/** Lightweight row for the estimates list page (no line items or photos). */
export type EstimateSummary = {
  id: string;
  status: EstimateStatus;
  title: string;
  total: number;
  version: number;
  createdAt: Date;
  customerName: string | null;
};

/**
 * Full estimate (line items + photos) augmented with the owner-view-only
 * fields the builder page needs: the linked customer snapshot, the originating
 * lead id, and the send/creation timestamps.
 */
export type EstimateDetail = EstimateRecord & {
  customer: EstimateCustomerSummary | null;
  leadId: string | null;
  sentAt: Date | null;
  createdAt: Date;
};

export type CreateEstimateLineItemInput = {
  description: string;
  category: EstimateLineItemCategory;
  quantity: number;
  unitPrice: number;
  total: number;
  sortOrder: number;
  aiGenerated: boolean;
  aiEvidence: string | null;
};

export type CreateEstimateInput = {
  organizationId: string;
  createdById: string;
  templateId?: string | null;
  leadId?: string | null;
  customerId?: string | null;
  title: string;
  description: string | null;
  notes: string | null;
  laborTotal: number;
  materialsTotal: number;
  markupPercent: number;
  discountAmount: number;
  taxRate: number;
  subtotal: number;
  total: number;
  validUntil: Date | null;
  aiModelVersion: string | null;
  lineItems: CreateEstimateLineItemInput[];
};

export type CreateEstimatePhotoInput = {
  organizationId: string;
  estimateId: string;
  storageKey: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  uploadedById: string;
};

/**
 * Repository contract for the estimate domain. The generation service and the
 * public estimate page depend on this interface (not on Prisma) so the logic is
 * fully unit-testable with an in-memory fake and decoupled from row-level
 * security. The production implementation lives in
 * `src/server/db/estimate-repository.ts`.
 */
export interface EstimateRepository {
  getSettings(organizationId: string): Promise<EstimateSettings | null>;
  getJobTemplate(
    organizationId: string,
    templateId: string,
  ): Promise<JobTemplateRecord | null>;
  createEstimate(input: CreateEstimateInput): Promise<EstimateRecord>;
  createEstimatePhoto(input: CreateEstimatePhotoInput): Promise<EstimatePhotoRecord>;
  updatePhotoAnalysis(photoId: string, analysis: PhotoAnalysisResult): Promise<void>;
  findEstimateForPublicAccess(
    estimateId: string,
    accessToken: string,
  ): Promise<PublicEstimateView | null>;
  approveEstimate(
    estimateId: string,
    accessToken: string,
  ): Promise<EstimateRecord | null>;
  rejectEstimate(
    estimateId: string,
    accessToken: string,
    reason: string,
  ): Promise<EstimateRecord | null>;
  /** List an organization's estimates (newest first) for the estimates list page. */
  listEstimates(organizationId: string): Promise<EstimateSummary[]>;
  /** Load a single estimate (with line items + photos) scoped to the org. */
  getEstimate(organizationId: string, estimateId: string): Promise<EstimateDetail | null>;
  /** List an organization's active job templates for the estimate template picker. */
  listJobTemplates(organizationId: string): Promise<JobTemplateRecord[]>;
  /** Transition a DRAFT estimate to SENT (owner sends the public link). */
  sendEstimate(
    organizationId: string,
    estimateId: string,
  ): Promise<EstimateRecord | null>;
}

// ---------------------------------------------------------------------------
// Money helpers
// ---------------------------------------------------------------------------

/** Round to cents, avoiding binary floating-point drift. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** USD currency formatting shared by the service and the public page. */
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    value,
  );
}

/** Statuses from which a customer may still approve or reject an estimate. */
export const RESPONDABLE_STATUSES: readonly EstimateStatus[] = [
  'DRAFT',
  'SENT',
  'VIEWED',
];

/** Whether an estimate is still open to a customer approve/reject response. */
export function isEstimateRespondable(status: EstimateStatus): boolean {
  return RESPONDABLE_STATUSES.includes(status);
}

/** Total estimated labor hours = sum of LABOR line quantities (in hours). */
export function totalLaborHours(
  items: EstimateLineItemRecord[] | ProcessedLineItem[],
): number {
  return roundMoney(
    items.filter((i) => i.category === 'LABOR').reduce((s, i) => s + i.quantity, 0),
  );
}

// ---------------------------------------------------------------------------
// Pricing & totals
// ---------------------------------------------------------------------------

export type ProcessedLineItem = {
  description: string;
  category: EstimateLineItemCategory;
  quantity: number;
  unitPrice: number;
  total: number;
  sortOrder: number;
  aiGenerated: boolean;
  aiEvidence: string;
};

/**
 * Apply Phase 1 pricing to the AI line items:
 *   - LABOR: unitPrice = the organization's default labor rate; total = rate ×
 *     hours. Labor quantity is in hours.
 *   - MATERIAL / EQUIPMENT / PERMIT / OTHER: no pricing catalog exists yet, so
 *     the price is left at 0 and the item is flagged "Needs pricing review" for
 *     the owner, preserving the AI's evidence.
 */
export function applyLaborPricing(
  aiItems: EstimateAIResult['lineItems'],
  laborRate: number,
): ProcessedLineItem[] {
  return aiItems.map((item, index) => {
    if (item.category === 'LABOR') {
      const unitPrice = laborRate;
      return {
        description: item.description,
        category: item.category,
        quantity: item.quantity,
        unitPrice,
        total: roundMoney(unitPrice * item.quantity),
        sortOrder: index,
        aiGenerated: true,
        aiEvidence: item.aiEvidence,
      };
    }
    const evidence = item.aiEvidence.trim();
    return {
      description: item.description,
      category: item.category,
      quantity: item.quantity,
      unitPrice: 0,
      total: 0,
      sortOrder: index,
      aiGenerated: true,
      aiEvidence: evidence
        ? `Needs pricing review — ${evidence}`
        : 'Needs pricing review.',
    };
  });
}

export type EstimateTotals = {
  laborTotal: number;
  materialsTotal: number;
  markupAmount: number;
  subtotal: number;
  taxAmount: number;
  total: number;
};

/**
 * Roll up line items into estimate totals. Markup applies to materials only
 * (standard trades practice; labor is not marked up). `subtotal` is the
 * pre-tax amount (after markup and discount); `total` adds tax.
 */
export function computeTotals(
  items: ProcessedLineItem[],
  markupPercent: number,
  discountAmount: number,
  taxRate: number,
): EstimateTotals {
  const laborTotal = roundMoney(
    items.filter((i) => i.category === 'LABOR').reduce((sum, i) => sum + i.total, 0),
  );
  const materialsTotal = roundMoney(
    items.filter((i) => i.category === 'MATERIAL').reduce((sum, i) => sum + i.total, 0),
  );
  const markupAmount = roundMoney((materialsTotal * markupPercent) / 100);
  const subtotal = roundMoney(
    laborTotal + materialsTotal + markupAmount - discountAmount,
  );
  const taxAmount = roundMoney((subtotal * taxRate) / 100);
  const total = roundMoney(subtotal + taxAmount);
  return { laborTotal, materialsTotal, markupAmount, subtotal, taxAmount, total };
}

// ---------------------------------------------------------------------------
// Prompt construction
// ---------------------------------------------------------------------------

export const ESTIMATE_GENERATION_SYSTEM_PROMPT = [
  'You are an estimating assistant for a home services company.',
  'Given a job description (and optionally a job template), produce a structured estimate.',
  'Break the work into line items, each with a clear description and a category.',
  'Use category LABOR for skilled work; set quantity to the labor hours that task will take and set unitPrice to 0 — the system applies the company labor rate automatically.',
  'Use MATERIAL, EQUIPMENT, PERMIT, or OTHER for anything that must be purchased or permitted; leave unitPrice at 0 because the owner prices these during review.',
  'For every line item, write a concise aiEvidence sentence explaining why it is needed.',
  'Provide a short title, a one-paragraph description summarizing the scope, an estimatedHours total across all labor, and notes for the owner.',
  'Return only the JSON object matching the requested schema.',
].join(' ');

/**
 * Build the chat messages sent to the AI provider. Exported so tests can
 * compute the exact prompt key the {@link TestAIProvider} is keyed by.
 */
export function buildEstimateMessages(
  systemPrompt: string,
  jobDescription: string,
  template: JobTemplateRecord | null,
  companyName: string,
): AIMessage[] {
  const sections: string[] = [
    `Company: ${companyName || 'the company'}.`,
    'Generate a structured estimate from the job description below.',
  ];
  if (template) {
    const items = template.defaultItems
      .map((i) => `- ${i.description} (${i.category}, qty ${i.quantity})`)
      .join('\n');
    sections.push(
      `A job template "${template.name}" was selected. Use these default line items as the starting point and expand on them as needed:`,
      items || '(template has no default items)',
    );
    if (template.estimatedHours != null) {
      sections.push(`Template estimated-hours guideline: ${template.estimatedHours}.`);
    }
  }
  sections.push('Job description:', jobDescription.trim() || '(no description provided)');
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: sections.join('\n') },
  ];
}

// ---------------------------------------------------------------------------
// Generation service
// ---------------------------------------------------------------------------

export type EstimateGenerationDeps = {
  ai: AIProvider;
  storage: StorageProvider;
  repo: EstimateRepository;
};

export type GenerateEstimateInput = {
  organizationId: string;
  /** Membership/user id recorded as the estimate creator and photo uploader. */
  createdById: string;
  jobDescription: string;
  templateId?: string | null;
  leadId?: string | null;
  customerId?: string | null;
  photos?: PhotoFile[];
  aiModelVersion?: string | null;
};

/**
 * Generate an AI estimate end to end:
 *   1. load org settings (labor rate, markup, tax, validity) and optional template;
 *   2. ask the AI for a structured estimate, seeded with the template defaults;
 *   3. apply Phase 1 labor pricing and flag unpriced materials for review;
 *   4. roll up totals and persist the estimate as DRAFT (version 1);
 *   5. for each provided photo, upload to storage, create an EstimatePhoto,
 *      run vision analysis, and store the labeled result.
 */
export async function generateEstimate(
  deps: EstimateGenerationDeps,
  input: GenerateEstimateInput,
): Promise<EstimateRecord> {
  const settings = await deps.repo.getSettings(input.organizationId);
  if (!settings) {
    throw new Error(
      `Estimate generation requires configured organization settings for ${input.organizationId}.`,
    );
  }

  const template = input.templateId
    ? await deps.repo.getJobTemplate(input.organizationId, input.templateId)
    : null;

  const aiResult = await deps.ai.completeWithSchema({
    schema: estimateSchema,
    messages: buildEstimateMessages(
      ESTIMATE_GENERATION_SYSTEM_PROMPT,
      input.jobDescription,
      template,
      settings.companyName,
    ),
    temperature: 0.2,
  });

  const lineItems = applyLaborPricing(aiResult.lineItems, settings.defaultLaborRate);
  const totals = computeTotals(
    lineItems,
    settings.defaultMarkupPercent,
    0, // discount is applied by the owner during review
    settings.defaultTaxRate,
  );

  const validUntil =
    settings.estimateValidityDays > 0
      ? new Date(Date.now() + settings.estimateValidityDays * 24 * 60 * 60 * 1000)
      : null;

  const notes = [`Estimated labor hours: ${aiResult.estimatedHours}`, aiResult.notes]
    .filter((part) => part.trim().length > 0)
    .join('\n\n');

  const estimate = await deps.repo.createEstimate({
    organizationId: input.organizationId,
    createdById: input.createdById,
    templateId: input.templateId ?? null,
    leadId: input.leadId ?? null,
    customerId: input.customerId ?? null,
    title: aiResult.title,
    description: aiResult.description,
    notes,
    laborTotal: totals.laborTotal,
    materialsTotal: totals.materialsTotal,
    markupPercent: settings.defaultMarkupPercent,
    discountAmount: 0,
    taxRate: settings.defaultTaxRate,
    subtotal: totals.subtotal,
    total: totals.total,
    validUntil,
    aiModelVersion: input.aiModelVersion ?? null,
    lineItems: lineItems.map((item) => ({
      description: item.description,
      category: item.category,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.total,
      sortOrder: item.sortOrder,
      aiGenerated: item.aiGenerated,
      aiEvidence: item.aiEvidence,
    })),
  });

  const photos: EstimatePhotoRecord[] = [];
  if (input.photos && input.photos.length > 0) {
    for (const file of input.photos) {
      const photo = await ingestAndAnalyzePhoto(
        { ai: deps.ai, storage: deps.storage, repo: deps.repo },
        {
          organizationId: input.organizationId,
          estimateId: estimate.id,
          uploadedById: input.createdById,
          file,
          jobDescription: input.jobDescription,
        },
      );
      photos.push(photo);
    }
  }

  return { ...estimate, photos };
}
