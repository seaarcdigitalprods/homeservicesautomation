import { Prisma } from '@/generated/prisma/client';
import { withTenantRepository } from '@/server/db';

/**
 * Organization settings repository. `organization_settings` is a standard
 * tenant table (org-scoped RLS via `app.organization_id` + active membership),
 * so every method runs inside a {@link withTenantRepository} transaction that
 * resolves the caller's membership and gates on `settings:read` / `settings:write`.
 *
 * There is exactly one row per organization (provisioned with the workspace);
 * `getSettings` falls back to documented defaults if a row is missing.
 */

export type SettingsView = {
  companyName: string;
  logoUrl: string | null;
  timezone: string;
  businessHours: Record<string, unknown>;
  serviceTypes: string[];
  voiceAiEnabled: boolean;
  voiceAiProvider: string;
  voiceAiModel: string;
  voiceAiSystemPrompt: string | null;
  emergencyKeywords: string[];
  onCallTechMembershipId: string | null;
  defaultLaborRate: number;
  defaultMarkupPercent: number;
  defaultTaxRate: number;
  estimateValidityDays: number;
  smsAutoReplyEnabled: boolean;
  smsAutoReplyMessage: string | null;
  fromPhone: string | null;
  fromEmail: string | null;
  emailProvider: string;
  brandVoice: string | null;
};

/** Writable settings payload — mirrors the persisted view. */
export type SettingsInput = SettingsView;

export interface SettingsRepository {
  getSettings(userId: string, organizationId: string): Promise<SettingsView>;
  saveSettings(
    userId: string,
    organizationId: string,
    input: SettingsInput,
  ): Promise<SettingsView>;
}

const DEFAULT_SETTINGS: SettingsView = {
  companyName: '',
  logoUrl: null,
  timezone: 'America/Chicago',
  businessHours: {},
  serviceTypes: [],
  voiceAiEnabled: true,
  voiceAiProvider: 'openai',
  voiceAiModel: 'gpt-4o-mini',
  voiceAiSystemPrompt: null,
  emergencyKeywords: ['emergency', 'flooding', 'fire', 'gas leak'],
  onCallTechMembershipId: null,
  defaultLaborRate: 100,
  defaultMarkupPercent: 30,
  defaultTaxRate: 0,
  estimateValidityDays: 30,
  smsAutoReplyEnabled: true,
  smsAutoReplyMessage: null,
  fromPhone: null,
  fromEmail: null,
  emailProvider: 'resend',
  brandVoice: null,
};

function toSettingsView(row: Prisma.OrganizationSettingsGetPayload<{}>): SettingsView {
  return {
    companyName: row.companyName,
    logoUrl: row.logoUrl,
    timezone: row.timezone,
    businessHours: (row.businessHours as Record<string, unknown>) ?? {},
    serviceTypes: row.serviceTypes,
    voiceAiEnabled: row.voiceAiEnabled,
    voiceAiProvider: row.voiceAiProvider,
    voiceAiModel: row.voiceAiModel,
    voiceAiSystemPrompt: row.voiceAiSystemPrompt,
    emergencyKeywords: row.emergencyKeywords,
    onCallTechMembershipId: row.onCallTechMembershipId,
    defaultLaborRate: row.defaultLaborRate.toNumber(),
    defaultMarkupPercent: row.defaultMarkupPercent.toNumber(),
    defaultTaxRate: row.defaultTaxRate.toNumber(),
    estimateValidityDays: row.estimateValidityDays,
    smsAutoReplyEnabled: row.smsAutoReplyEnabled,
    smsAutoReplyMessage: row.smsAutoReplyMessage,
    fromPhone: row.fromPhone,
    fromEmail: row.fromEmail,
    emailProvider: row.emailProvider,
    brandVoice: row.brandVoice,
  };
}

/**
 * Build a {@link SettingsRepository} that persists through the base Prisma
 * client via tenant transactions. Holds no mutable state; call once per request.
 */
export function createSettingsRepository(): SettingsRepository {
  return {
    async getSettings(userId, organizationId) {
      return withTenantRepository({ userId, organizationId }, 'settings:read', async (repo) => {
        const row = await repo.db.organizationSettings.findUnique({
          where: { organizationId },
        });
        return row ? toSettingsView(row) : { ...DEFAULT_SETTINGS };
      });
    },

    async saveSettings(userId, organizationId, input) {
      return withTenantRepository({ userId, organizationId }, 'settings:write', async (repo) => {
        const row = await repo.db.organizationSettings.upsert({
          where: { organizationId },
          create: {
            organizationId,
            companyName: input.companyName,
            logoUrl: input.logoUrl,
            timezone: input.timezone,
            businessHours: input.businessHours as Prisma.InputJsonValue,
            serviceTypes: input.serviceTypes,
            voiceAiEnabled: input.voiceAiEnabled,
            voiceAiProvider: input.voiceAiProvider,
            voiceAiModel: input.voiceAiModel,
            voiceAiSystemPrompt: input.voiceAiSystemPrompt,
            emergencyKeywords: input.emergencyKeywords,
            onCallTechMembershipId: input.onCallTechMembershipId,
            defaultLaborRate: input.defaultLaborRate,
            defaultMarkupPercent: input.defaultMarkupPercent,
            defaultTaxRate: input.defaultTaxRate,
            estimateValidityDays: input.estimateValidityDays,
            smsAutoReplyEnabled: input.smsAutoReplyEnabled,
            smsAutoReplyMessage: input.smsAutoReplyMessage,
            fromPhone: input.fromPhone,
            fromEmail: input.fromEmail,
            emailProvider: input.emailProvider,
            brandVoice: input.brandVoice,
          },
          update: {
            companyName: input.companyName,
            logoUrl: input.logoUrl,
            timezone: input.timezone,
            businessHours: input.businessHours as Prisma.InputJsonValue,
            serviceTypes: input.serviceTypes,
            voiceAiEnabled: input.voiceAiEnabled,
            voiceAiProvider: input.voiceAiProvider,
            voiceAiModel: input.voiceAiModel,
            voiceAiSystemPrompt: input.voiceAiSystemPrompt,
            emergencyKeywords: input.emergencyKeywords,
            onCallTechMembershipId: input.onCallTechMembershipId,
            defaultLaborRate: input.defaultLaborRate,
            defaultMarkupPercent: input.defaultMarkupPercent,
            defaultTaxRate: input.defaultTaxRate,
            estimateValidityDays: input.estimateValidityDays,
            smsAutoReplyEnabled: input.smsAutoReplyEnabled,
            smsAutoReplyMessage: input.smsAutoReplyMessage,
            fromPhone: input.fromPhone,
            fromEmail: input.fromEmail,
            emailProvider: input.emailProvider,
            brandVoice: input.brandVoice,
          },
        });
        return toSettingsView(row);
      });
    },
  };
}
