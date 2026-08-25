import type { TechStatus } from '@/generated/prisma/enums';

import type {
  CommunicationDeps,
  CommunicationContext,
  TriggerResult,
} from './communications';
import { sendTechEnRoute } from './communications';

export type { TechStatus } from '@/generated/prisma/enums';

// ---------------------------------------------------------------------------
// Status surface (dispatcher polling payload)
// ---------------------------------------------------------------------------

/**
 * Snapshot of a single technician's real-time status, surfaced to the
 * dispatcher via the polling endpoint. `currentJob` is populated only when the
 * tech is actively on a visit (`ON_SITE` or `EN_ROUTE`); it is `null` for
 * `OFFLINE`, `AVAILABLE`, and `ON_BREAK` so the dispatcher board stays focused
 * on in-flight work.
 */
export type TechStatusRecord = {
  id: string;
  name: string;
  status: TechStatus;
  /** ISO timestamp of the last status transition (the technician row `updatedAt`). */
  lastUpdatedAt: string;
  currentJob: CurrentJobInfo | null;
};

export type CurrentJobInfo = {
  jobId: string;
  title: string;
  serviceType: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  scheduledStart: string | null;
};

/** Statuses that carry an in-flight job on the dispatcher board. */
export const ACTIVE_JOB_STATUSES: readonly TechStatus[] = ['EN_ROUTE', 'ON_SITE'];

export function isActiveJobStatus(status: TechStatus): boolean {
  return (ACTIVE_JOB_STATUSES as readonly string[]).includes(status);
}

// ---------------------------------------------------------------------------
// Persistence boundary
// ---------------------------------------------------------------------------

/**
 * Subset of a job's address used to build the en-route ETA notification. The
 * communication engine flattens these into the `{{jobAddress}}` template token.
 */
export type JobAddressParts = {
  addressLine1: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
};

/**
 * Everything the service needs to compose a `tech.en_route` ETA notification
 * for a technician's active job, short of the company branding + customer
 * contact (which are resolved through the {@link CommunicationRepository} so the
 * tech-tracking repo never duplicates that lookup).
 */
export type EnRouteContext = {
  jobId: string;
  customerId: string;
  technicianName: string;
  scheduledStart: Date | null;
  jobAddress: JobAddressParts;
};

/**
 * Repository contract for tech tracking. The service depends on this interface
 * (not on Prisma) so the status-transition and ETA-trigger logic are fully
 * unit-testable with an in-memory fake and decoupled from row-level security.
 *
 * The production implementation lives in `src/server/db/tech-tracking-repository.ts`.
 */
export interface TechTrackingRepository {
  getTechnicianWithStatus(
    userId: string,
    organizationId: string,
    technicianId: string,
  ): Promise<TechStatusRecord | null>;
  setStatus(
    userId: string,
    organizationId: string,
    technicianId: string,
    status: TechStatus,
  ): Promise<TechStatusRecord | null>;
  listActiveTechStatuses(
    userId: string,
    organizationId: string,
  ): Promise<TechStatusRecord[]>;
  /** Resolve the active job + customer to notify when a tech marks themselves en route. */
  getEnRouteContext(
    userId: string,
    organizationId: string,
    technicianId: string,
  ): Promise<EnRouteContext | null>;
  /**
   * Whether a technician row is linked to the caller's own membership — used to
   * gate self-service status updates for the `TECHNICIAN` role (a tech may only
   * update their own status). Tenant-scoped via the composite unique lookup.
   */
  isTechnicianOwnedByUser(
    userId: string,
    organizationId: string,
    technicianId: string,
  ): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Service dependencies
// ---------------------------------------------------------------------------

export type TechTrackingDeps = {
  repo: TechTrackingRepository;
  /** Communication engine used to fire the `tech.en_route` ETA notification. */
  communications: CommunicationDeps;
};

export type UpdateTechStatusInput = {
  userId: string;
  organizationId: string;
  technicianId: string;
  status: TechStatus;
};

export type UpdateTechStatusResult = {
  ok: boolean;
  status: TechStatusRecord | null;
  /** The ETA notification outcome, present only when an en-route transition fired a send. */
  notification: TriggerResult | null;
};

// ---------------------------------------------------------------------------
// Core operations
// ---------------------------------------------------------------------------

/**
 * Persist a technician status change. When the transition is *into* `EN_ROUTE`
 * (the previous status was something else), the service fires the
 * `tech.en_route` ETA notification for the tech's active job — delegating to the
 * communication engine's idempotent dispatch so a repeated PATCH never double-sends.
 *
 * Returns `{ ok: false }` when the technician does not exist for this tenant.
 */
export async function updateTechStatus(
  deps: TechTrackingDeps,
  input: UpdateTechStatusInput,
): Promise<UpdateTechStatusResult> {
  const existing = await deps.repo.getTechnicianWithStatus(
    input.userId,
    input.organizationId,
    input.technicianId,
  );
  if (!existing) return { ok: false, status: null, notification: null };

  const updated = await deps.repo.setStatus(
    input.userId,
    input.organizationId,
    input.technicianId,
    input.status,
  );
  if (!updated) return { ok: false, status: null, notification: null };

  // Fire the ETA notification only on the *transition* into EN_ROUTE — a
  // repeated PATCH that re-asserts EN_ROUTE is a no-op notification-wise, and
  // the communication engine's idempotency key guards against double-sends
  // regardless.
  let notification: TriggerResult | null = null;
  if (input.status === 'EN_ROUTE' && existing.status !== 'EN_ROUTE') {
    notification = await triggerEnRouteNotification(deps, input, updated.name);
  }

  return { ok: true, status: updated, notification };
}

/**
 * Resolve the technician's active job and dispatch the `tech.en_route` SMS.
 * Returns `null` (no notification) when the tech has no active job to notify
 * about, or when the customer has no contact info on file.
 */
async function triggerEnRouteNotification(
  deps: TechTrackingDeps,
  input: UpdateTechStatusInput,
  technicianName: string,
): Promise<TriggerResult | null> {
  const enRoute = await deps.repo.getEnRouteContext(
    input.userId,
    input.organizationId,
    input.technicianId,
  );
  if (!enRoute) return null;

  const [branding, contact] = await Promise.all([
    deps.communications.repo.getOrganizationBranding(input.organizationId),
    deps.communications.repo.getCustomerContact(input.organizationId, enRoute.customerId),
  ]);
  if (!contact) return null;

  const context: CommunicationContext = {
    organizationId: input.organizationId,
    customerId: enRoute.customerId,
    jobId: enRoute.jobId,
    customer: { name: contact.name, phone: contact.phone, email: contact.email },
    job: {
      scheduledStart: enRoute.scheduledStart,
      completedAt: null,
      addressLine1: enRoute.jobAddress.addressLine1,
      city: enRoute.jobAddress.city,
      region: enRoute.jobAddress.region,
      postalCode: enRoute.jobAddress.postalCode,
      estimateTotal: null,
    },
    technician: { name: technicianName },
    company: {
      name: branding.name,
      fromPhone: branding.fromPhone,
      fromEmail: branding.fromEmail,
    },
  };

  return sendTechEnRoute(deps.communications, context);
}

/**
 * Current real-time status of every active technician in the organization — the
 * payload the dispatcher polls every 15–30s. `currentJob` is populated only for
 * techs who are `ON_SITE` or `EN_ROUTE`.
 */
export async function getActiveTechStatuses(
  deps: TechTrackingDeps,
  userId: string,
  organizationId: string,
): Promise<TechStatusRecord[]> {
  return deps.repo.listActiveTechStatuses(userId, organizationId);
}
