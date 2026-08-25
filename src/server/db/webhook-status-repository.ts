import { Prisma } from '@/generated/prisma/client';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * Delivery-status persistence for provider webhook callbacks.
 *
 * Status callbacks (Twilio SMS/voice, Resend email) originate from the provider
 * with no authenticated user session — the same ingestion context as
 * `lead-ingestion.ts`. Each method therefore opens a short transaction, resolves
 * the tenant row by its provider-unique identifier *first* (a bootstrap lookup
 * that requires the ingestion DB role's `BYPASSRLS` to read without a
 * pre-resolved organization context), then labels `app.organization_id` for the
 * scoped write.
 *
 * Until that ingestion role is provisioned these methods cannot run against the
 * RLS-protected tables at runtime; the signature-validation logic they depend on
 * is unit-tested in `webhooks.test.ts`.
 */

async function setOrgContext(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}

export type CommunicationStatusPatch = {
  externalStatus: string;
  /** Provider event payload, stored verbatim on `Communication.externalResult`. */
  raw: Record<string, unknown>;
  /** Internal lifecycle status to set (`SENT`/`FAILED`); omitted to leave unchanged. */
  status?: string;
  /** Extra metadata merged into `Communication.statusMetadata` (e.g. event type/timestamps). */
  statusMetadata?: Record<string, unknown>;
};

export type CallStatusPatch = {
  /** Twilio `CallStatus` (initiated, ringing, in-progress, completed, …). */
  callStatus: string;
  /** Twilio `CallDuration` in seconds, when present. */
  durationSeconds?: number | null;
  raw: Record<string, unknown>;
};

export interface WebhookStatusRepository {
  /** Update the Communication row whose `externalMessageId` is the Twilio MessageSid. */
  updateSmsStatus(messageSid: string, patch: CommunicationStatusPatch): Promise<boolean>;
  /** Update the Communication row whose `externalMessageId` is the Resend email id. */
  updateEmailStatus(emailId: string, patch: CommunicationStatusPatch): Promise<boolean>;
  /** Update the CallLog row matching the Twilio `CallSid`. */
  updateCallStatus(callSid: string, patch: CallStatusPatch): Promise<boolean>;
}

/**
 * Resolve a Communication by its provider message id and persist the delivery
 * status. Returns `false` when no Communication matches (e.g. a message sent
 * outside the dispatch engine) so the route can still acknowledge the callback.
 */
async function updateCommunicationByExternalId(
  externalMessageId: string,
  patch: CommunicationStatusPatch,
): Promise<boolean> {
  const prisma = getBasePrisma();
  return prisma.$transaction(async (tx) => {
    const existing = await tx.communication.findFirst({
      where: { externalMessageId },
      select: { id: true, organizationId: true, statusMetadata: true },
    });
    if (!existing) return false;

    await setOrgContext(tx, existing.organizationId);

    const priorMetadata = (existing.statusMetadata as Record<string, unknown> | null) ?? {};
    const mergedMetadata: Record<string, unknown> = {
      ...priorMetadata,
      lastEvent: patch.externalStatus,
      ...(patch.statusMetadata ?? {}),
    };

    const data: Prisma.CommunicationUpdateInput = {
      externalStatus: patch.externalStatus,
      externalResult: patch.raw as Prisma.InputJsonValue,
      statusMetadata: mergedMetadata as Prisma.InputJsonValue,
    };
    if (patch.status) data.status = patch.status;

    await tx.communication.update({ where: { id: existing.id }, data });
    return true;
  });
}

/**
 * Build a {@link WebhookStatusRepository} that persists through the base Prisma
 * client. Holds no mutable state; call once per webhook request.
 */
export function createWebhookStatusRepository(): WebhookStatusRepository {
  return {
    async updateSmsStatus(messageSid, patch) {
      return updateCommunicationByExternalId(messageSid, patch);
    },

    async updateEmailStatus(emailId, patch) {
      return updateCommunicationByExternalId(emailId, patch);
    },

    async updateCallStatus(callSid, patch) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const existing = await tx.callLog.findUnique({
          where: { twilioCallSid: callSid },
          select: { id: true, organizationId: true },
        });
        if (!existing) return false;

        await setOrgContext(tx, existing.organizationId);

        const data: Prisma.CallLogUpdateInput = { outcome: patch.callStatus };
        if (patch.durationSeconds !== undefined && patch.durationSeconds !== null) {
          data.durationSeconds = patch.durationSeconds;
        }

        await tx.callLog.update({ where: { id: existing.id }, data });
        return true;
      });
    },
  };
}
