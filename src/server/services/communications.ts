import { createHash } from 'node:crypto';

import type { EmailProvider } from '@/server/providers/email';
import type { SmsProvider } from '@/server/providers/sms';

import type {
  CommunicationChannel,
  CommunicationDirection,
  CommunicationType,
} from '@/generated/prisma/enums';

export type {
  CommunicationChannel,
  CommunicationDirection,
  CommunicationType,
} from '@/generated/prisma/enums';

// ---------------------------------------------------------------------------
// Status constants
// ---------------------------------------------------------------------------

/**
 * Internal lifecycle status stored on `Communication.status`. The Prisma column
 * defaults to `SENT`, but the dispatch flow writes it explicitly so the
 * idempotency check (`=== SUCCEEDED_STATUS`) is unambiguous.
 */
export const PENDING_STATUS = 'PENDING';
export const SUCCEEDED_STATUS = 'SENT';
export const FAILED_STATUS = 'FAILED';

/** CommunicationType values that originate from automated event triggers. */
export const AUTOMATED_TYPES: readonly CommunicationType[] = [
  'APPOINTMENT_CONFIRMATION',
  'APPOINTMENT_REMINDER',
  'TECH_EN_ROUTE',
  'POST_JOB_FOLLOWUP',
  'REVIEW_REQUEST',
  'SEASONAL_MAINTENANCE',
  'RE_ENGAGEMENT',
];

// ---------------------------------------------------------------------------
// Template engine
// ---------------------------------------------------------------------------

/**
 * Substitutable variables. The seven names called out in the spec are typed
 * explicitly; `renderTemplate` substitutes any `{{name}}` token it encounters,
 * so campaign-specific tokens (e.g. `{{reviewLink}}`) work without a schema
 * change.
 */
export type TemplateVariables = {
  customerName?: string | null;
  technicianName?: string | null;
  jobDate?: string | null;
  jobTime?: string | null;
  estimateTotal?: string | null;
  companyName?: string | null;
  jobAddress?: string | null;
  reviewLink?: string | null;
};

export type TemplateLike = {
  body: string;
  subject?: string | null;
};

export type RenderedTemplate = {
  body: string;
  subject: string | null;
};

const TEMPLATE_VAR_REGEX = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;

/**
 * Populate a template's `{{variable}}` tokens with the supplied values.
 * Missing or null variables resolve to an empty string so a partially-filled
 * preview never leaks raw `{{…}}` markup to a customer.
 */
export function renderTemplate(
  template: TemplateLike,
  variables: Record<string, string | null | undefined>,
): RenderedTemplate {
  const substitute = (text: string): string =>
    text.replace(TEMPLATE_VAR_REGEX, (_match, name: string) => {
      const value = variables[name];
      return value == null || value.length === 0 ? '' : value;
    });
  return {
    body: substitute(template.body),
    subject: template.subject ? substitute(template.subject) : null,
  };
}

/**
 * Format a job's scheduled start into the `{{jobDate}}` / `{{jobTime}}` tokens.
 * Returns nulls when no date is set so the template renders cleanly.
 */
export function formatJobDateTime(scheduledStart: Date | null): {
  date: string | null;
  time: string | null;
} {
  if (!scheduledStart) return { date: null, time: null };
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(scheduledStart);
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(scheduledStart);
  return { date, time };
}

/**
 * Compose a single-line job address from its parts, omitting empty segments.
 */
export function formatJobAddress(job: {
  addressLine1: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [job.addressLine1, job.city, job.region, job.postalCode].filter(
    (part): part is string => Boolean(part && part.trim().length > 0),
  );
  return parts.length > 0 ? parts.join(', ') : null;
}

// ---------------------------------------------------------------------------
// Persistence boundary
// ---------------------------------------------------------------------------

export type CommunicationTemplateRecord = {
  id: string;
  organizationId: string;
  name: string;
  type: CommunicationType;
  channel: CommunicationChannel;
  subject: string | null;
  body: string;
  variables: string[];
  isActive: boolean;
};

export type CommunicationRecord = {
  id: string;
  organizationId: string;
  customerId: string | null;
  jobId: string | null;
  channel: CommunicationChannel;
  direction: CommunicationDirection;
  type: CommunicationType;
  subject: string | null;
  body: string | null;
  templateUsed: string | null;
  aiGenerated: boolean;
  externalMessageId: string | null;
  idempotencyKey: string | null;
  externalStatus: string | null;
  externalResult: Record<string, unknown> | null;
  status: string;
  statusMetadata: Record<string, unknown>;
  scheduledAt: Date | null;
  sentAt: Date | null;
  createdAt: Date;
};

export type ConversationSummary = {
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  lastMessageBody: string | null;
  lastMessageAt: Date;
  lastMessageDirection: CommunicationDirection;
  unreadCount: number;
  channel: CommunicationChannel;
};

export type CreateCommunicationInput = {
  organizationId: string;
  customerId: string | null;
  jobId: string | null;
  channel: CommunicationChannel;
  direction: CommunicationDirection;
  type: CommunicationType;
  subject?: string | null;
  body?: string | null;
  templateUsed?: string | null;
  aiGenerated?: boolean;
  externalMessageId?: string | null;
  idempotencyKey?: string | null;
  externalStatus?: string | null;
  externalResult?: Record<string, unknown> | null;
  status?: string;
  statusMetadata?: Record<string, unknown>;
  scheduledAt?: Date | null;
  sentAt?: Date | null;
};

export type UpdateCommunicationResultInput = {
  externalMessageId?: string | null;
  externalStatus?: string | null;
  externalResult?: Record<string, unknown> | null;
  status?: string;
  statusMetadata?: Record<string, unknown>;
  sentAt?: Date | null;
};

/**
 * Repository contract for the communication engine. The service depends on this
 * interface (not on Prisma) so the dispatch, idempotency, and template logic are
 * fully unit-testable with an in-memory fake and decoupled from row-level
 * security.
 *
 * The production implementation lives in `src/server/db/communication-repository.ts`.
 */
export interface CommunicationRepository {
  /** Company display name + sender phone/email used to populate templates and send params. */
  getOrganizationBranding(
    organizationId: string,
  ): Promise<{ name: string; fromPhone: string | null; fromEmail: string | null }>;
  /** Customer contact snapshot used to route manual sends and fill variables. */
  getCustomerContact(
    organizationId: string,
    customerId: string,
  ): Promise<{ name: string; phone: string | null; email: string | null } | null>;
  findTemplateByType(
    organizationId: string,
    type: CommunicationType,
    channel: CommunicationChannel,
  ): Promise<CommunicationTemplateRecord | null>;
  findCommunicationByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<CommunicationRecord | null>;
  createCommunication(input: CreateCommunicationInput): Promise<CommunicationRecord>;
  updateCommunicationResult(
    id: string,
    patch: UpdateCommunicationResultInput,
  ): Promise<CommunicationRecord>;
  /** Whether the customer has already left a review (gates review-request sends). */
  hasReviewForCustomer(
    organizationId: string,
    customerId: string,
    sinceDate?: Date,
  ): Promise<boolean>;
  /** Mark inbound messages in a customer thread as read. */
  markThreadRead(organizationId: string, customerId: string): Promise<void>;
  listConversations(organizationId: string): Promise<ConversationSummary[]>;
  listThreadByCustomer(
    organizationId: string,
    customerId: string,
  ): Promise<CommunicationRecord[]>;
  listTemplates(organizationId: string): Promise<CommunicationTemplateRecord[]>;
}

// ---------------------------------------------------------------------------
// Idempotency
// ---------------------------------------------------------------------------

export type IdempotencyKeyParts = {
  organizationId: string;
  customerId: string;
  type: CommunicationType;
  channel: CommunicationChannel;
  /**
   * Discriminator that scopes the key to a single intent: the job id for
   * event-driven triggers, or the campaign id for bulk sends. Including it (plus
   * `channel`) guarantees the confirmation SMS and confirmation email for one
   * `job.scheduled` event get distinct keys instead of colliding.
   */
  scope: string;
};

/**
 * Derive a stable, unique idempotency key from the operation identity. The key
 * is a truncated SHA-256 of the component tuple so it stays compact while
 * remaining deterministic across retries — matching the external-idempotency
 * pattern (check-before-dispatch, persist-after-dispatch).
 */
export function buildIdempotencyKey(parts: IdempotencyKeyParts): string {
  const raw = [
    parts.organizationId,
    parts.customerId,
    parts.type,
    parts.channel,
    parts.scope,
  ].join(':');
  const hash = createHash('sha256').update(raw).digest('hex').slice(0, 32);
  return `comm-${hash}`;
}

// ---------------------------------------------------------------------------
// Default templates (used when an org has not configured a custom one)
// ---------------------------------------------------------------------------

type DefaultTemplate = {
  name: string;
  sms: { subject: null; body: string };
  email: { subject: string; body: string };
};

const DEFAULT_TEMPLATES: Record<
  | 'APPOINTMENT_CONFIRMATION'
  | 'APPOINTMENT_REMINDER'
  | 'TECH_EN_ROUTE'
  | 'POST_JOB_FOLLOWUP'
  | 'REVIEW_REQUEST',
  DefaultTemplate
> = {
  APPOINTMENT_CONFIRMATION: {
    name: 'Appointment confirmation',
    sms: {
      subject: null,
      body: 'Hi {{customerName}}, this is {{companyName}} confirming your appointment on {{jobDate}} at {{jobTime}} at {{jobAddress}}. Reply C to confirm or R to reschedule.',
    },
    email: {
      subject: 'Your appointment is confirmed — {{companyName}}',
      body: [
        'Hi {{customerName}},',
        '',
        'Your appointment with {{companyName}} is confirmed for {{jobDate}} at {{jobTime}} at {{jobAddress}}.',
        '',
        'Reply to this email or call us with any questions. We look forward to seeing you!',
      ].join('\n'),
    },
  },
  APPOINTMENT_REMINDER: {
    name: 'Appointment reminder',
    sms: {
      subject: null,
      body: 'Reminder from {{companyName}}: {{technicianName}} is scheduled to visit {{jobAddress}} on {{jobDate}} at {{jobTime}}. See you then!',
    },
    email: {
      subject: 'Appointment reminder from {{companyName}}',
      body: [
        'Hi {{customerName}},',
        '',
        'This is a reminder that {{technicianName}} from {{companyName}} is scheduled to visit {{jobAddress}} on {{jobDate}} at {{jobTime}}.',
      ].join('\n'),
    },
  },
  TECH_EN_ROUTE: {
    name: 'Technician en route',
    sms: {
      subject: null,
      body: '{{technicianName}} from {{companyName}} is on the way to {{jobAddress}} and should arrive shortly.',
    },
    email: {
      subject: 'Your technician is on the way — {{companyName}}',
      body: [
        'Hi {{customerName}},',
        '',
        '{{technicianName}} from {{companyName}} is on the way to {{jobAddress}} and should arrive shortly.',
      ].join('\n'),
    },
  },
  POST_JOB_FOLLOWUP: {
    name: 'Post-visit follow-up',
    sms: {
      subject: null,
      body: 'Thanks for choosing {{companyName}}, {{customerName}}! How did we do? Reply to rate your visit.',
    },
    email: {
      subject: 'How did we do? — {{companyName}}',
      body: [
        'Hi {{customerName}},',
        '',
        'Thanks for choosing {{companyName}}. We would love to hear how your visit went — just reply to this email and let us know.',
      ].join('\n'),
    },
  },
  REVIEW_REQUEST: {
    name: 'Review request',
    sms: {
      subject: null,
      body: 'Thanks again for choosing {{companyName}}, {{customerName}}. If we earned it, a quick review means a lot: {{reviewLink}}',
    },
    email: {
      subject: 'Leave us a review — {{companyName}}',
      body: [
        'Hi {{customerName}},',
        '',
        'Thanks again for choosing {{companyName}}. If we earned it, a quick review helps us keep serving neighbors like you:',
        '{{reviewLink}}',
      ].join('\n'),
    },
  },
};

// ---------------------------------------------------------------------------
// Dispatch dependencies & context
// ---------------------------------------------------------------------------

export type CommunicationDeps = {
  sms: SmsProvider;
  email: EmailProvider;
  repo: CommunicationRepository;
};

export type CommunicationContext = {
  organizationId: string;
  customerId: string;
  jobId: string;
  customer: {
    name: string;
    phone: string | null;
    email: string | null;
  };
  job: {
    scheduledStart: Date | null;
    completedAt: Date | null;
    addressLine1: string | null;
    city: string | null;
    region: string | null;
    postalCode: string | null;
    estimateTotal: string | null;
  };
  technician: {
    name: string | null;
  };
  company: {
    name: string;
    fromPhone: string | null;
    fromEmail: string | null;
  };
  /** Public review link injected into review-request templates. */
  reviewLink?: string | null;
};

/** Build the variable map consumed by `renderTemplate` from a full context. */
export function buildTemplateVariables(
  context: CommunicationContext,
): TemplateVariables {
  const { date, time } = formatJobDateTime(context.job.scheduledStart);
  return {
    customerName: context.customer.name,
    technicianName: context.technician.name,
    jobDate: date,
    jobTime: time,
    estimateTotal: context.job.estimateTotal,
    companyName: context.company.name,
    jobAddress: formatJobAddress(context.job),
    reviewLink: context.reviewLink ?? null,
  };
}

// ---------------------------------------------------------------------------
// Core dispatch (idempotent)
// ---------------------------------------------------------------------------

export type ResolvedTemplate = {
  name: string;
  subject: string | null;
  body: string;
};

export type DispatchParams = {
  organizationId: string;
  customerId: string;
  /** Job id (event triggers) or campaign id (bulk sends) — scopes the idempotency key. */
  scope: string;
  jobId?: string | null;
  type: CommunicationType;
  channel: CommunicationChannel;
  to: string;
  from: string | null;
  template: ResolvedTemplate;
  variables: TemplateVariables;
  scheduledAt?: Date | null;
};

export type DispatchOutcome = {
  communication: CommunicationRecord;
  channel: CommunicationChannel;
  /** True when a prior successful dispatch with the same key short-circuited this call. */
  skipped: boolean;
  /** True when a new message was actually handed to the provider. */
  dispatched: boolean;
  error?: string;
};

/**
 * Resolve a stored template for a type/channel, falling back to the curated
 * default when the org has none configured (or it is inactive).
 */
export async function resolveTemplate(
  deps: CommunicationDeps,
  organizationId: string,
  type: CommunicationType,
  channel: CommunicationChannel,
  fallback: ResolvedTemplate,
): Promise<ResolvedTemplate> {
  const stored = await deps.repo.findTemplateByType(organizationId, type, channel);
  if (stored && stored.isActive) {
    return { name: stored.name, subject: stored.subject, body: stored.body };
  }
  return fallback;
}

function defaultTemplate(
  type: keyof typeof DEFAULT_TEMPLATES,
  channel: CommunicationChannel,
): ResolvedTemplate {
  const base = DEFAULT_TEMPLATES[type];
  if (channel === 'EMAIL') {
    return { name: base.name, subject: base.email.subject, body: base.email.body };
  }
  return { name: base.name, subject: base.sms.subject, body: base.sms.body };
}

/**
 * The single idempotent send path. Implements the external-idempotency pattern:
 *   1. Derive the key and look for an already-succeeded Communication.
 *   2. If found, skip re-dispatch and return the persisted record.
 *   3. Otherwise create a PENDING record, dispatch via the provider, then
 *      persist the external result (message id + provider status) and flip the
 *      record to SENT — or FAILED on error, without re-throwing.
 */
export async function dispatchTemplatedMessage(
  deps: CommunicationDeps,
  params: DispatchParams,
): Promise<DispatchOutcome> {
  const idempotencyKey = buildIdempotencyKey({
    organizationId: params.organizationId,
    customerId: params.customerId,
    type: params.type,
    channel: params.channel,
    scope: params.scope,
  });

  // Step 1 — skip if a prior dispatch with this key already succeeded.
  const existing = await deps.repo.findCommunicationByIdempotencyKey(idempotencyKey);
  if (existing && existing.status === SUCCEEDED_STATUS) {
    return { communication: existing, channel: params.channel, skipped: true, dispatched: false };
  }

  const rendered = renderTemplate(params.template, params.variables);

  const created = await deps.repo.createCommunication({
    organizationId: params.organizationId,
    customerId: params.customerId,
    jobId: params.jobId ?? null,
    channel: params.channel,
    direction: 'OUTBOUND',
    type: params.type,
    subject: rendered.subject,
    body: rendered.body,
    templateUsed: params.template.name,
    aiGenerated: false,
    idempotencyKey,
    status: PENDING_STATUS,
    scheduledAt: params.scheduledAt ?? null,
  });

  try {
    let externalMessageId: string;
    let externalStatus: string;
    let externalResult: Record<string, unknown>;
    if (params.channel === 'SMS') {
      const result = await deps.sms.send({
        to: params.to,
        from: params.from ?? undefined,
        body: rendered.body,
        idempotencyKey,
      });
      externalMessageId = result.sid;
      externalStatus = result.status;
      externalResult = { sid: result.sid, status: result.status };
    } else {
      const result = await deps.email.send({
        from: params.from ?? '',
        to: params.to,
        subject: rendered.subject ?? '',
        text: rendered.body,
        idempotencyKey,
      });
      externalMessageId = result.id;
      externalStatus = SUCCEEDED_STATUS;
      externalResult = { id: result.id };
    }

    const updated = await deps.repo.updateCommunicationResult(created.id, {
      externalMessageId,
      externalStatus,
      externalResult,
      status: SUCCEEDED_STATUS,
      sentAt: new Date(),
    });
    return { communication: updated, channel: params.channel, skipped: false, dispatched: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Dispatch failed.';
    const failed = await deps.repo
      .updateCommunicationResult(created.id, {
        externalStatus: FAILED_STATUS,
        externalResult: { error: message },
        status: FAILED_STATUS,
      })
      .catch(() => created);
    return {
      communication: failed,
      channel: params.channel,
      skipped: false,
      dispatched: false,
      error: message,
    };
  }
}

// ---------------------------------------------------------------------------
// Event-driven triggers
// ---------------------------------------------------------------------------

export type TriggerResult = {
  type: CommunicationType;
  outcomes: DispatchOutcome[];
  /** True when nothing was dispatched (no contact, already sent, or review exists). */
  skipped: boolean;
  reason?: string;
};

function summarize(type: CommunicationType, outcomes: DispatchOutcome[]): TriggerResult {
  return {
    type,
    outcomes,
    skipped: outcomes.length === 0 || outcomes.every((outcome) => outcome.skipped),
  };
}

/**
 * `job.scheduled` — send a confirmation SMS and email using templates. Each
 * channel dispatches independently with its own idempotency key, so a missing
 * email address never blocks the SMS (and vice versa).
 */
export async function sendJobScheduledConfirmation(
  deps: CommunicationDeps,
  context: CommunicationContext,
): Promise<TriggerResult> {
  const variables = buildTemplateVariables(context);
  const outcomes: DispatchOutcome[] = [];

  if (context.customer.phone) {
    outcomes.push(
      await dispatchTemplatedMessage(deps, {
        organizationId: context.organizationId,
        customerId: context.customerId,
        scope: context.jobId,
        jobId: context.jobId,
        type: 'APPOINTMENT_CONFIRMATION',
        channel: 'SMS',
        to: context.customer.phone,
        from: context.company.fromPhone,
        template: await resolveTemplate(
          deps,
          context.organizationId,
          'APPOINTMENT_CONFIRMATION',
          'SMS',
          defaultTemplate('APPOINTMENT_CONFIRMATION', 'SMS'),
        ),
        variables,
        scheduledAt: context.job.scheduledStart,
      }),
    );
  }

  if (context.customer.email) {
    outcomes.push(
      await dispatchTemplatedMessage(deps, {
        organizationId: context.organizationId,
        customerId: context.customerId,
        scope: context.jobId,
        jobId: context.jobId,
        type: 'APPOINTMENT_CONFIRMATION',
        channel: 'EMAIL',
        to: context.customer.email,
        from: context.company.fromEmail,
        template: await resolveTemplate(
          deps,
          context.organizationId,
          'APPOINTMENT_CONFIRMATION',
          'EMAIL',
          defaultTemplate('APPOINTMENT_CONFIRMATION', 'EMAIL'),
        ),
        variables,
        scheduledAt: context.job.scheduledStart,
      }),
    );
  }

  return summarize('APPOINTMENT_CONFIRMATION', outcomes);
}

/**
 * `job.reminder` (24h before) — send a reminder SMS to the customer.
 */
export async function sendJobReminder(
  deps: CommunicationDeps,
  context: CommunicationContext,
): Promise<TriggerResult> {
  if (!context.customer.phone) {
    return { type: 'APPOINTMENT_REMINDER', outcomes: [], skipped: true, reason: 'no_phone' };
  }
  const variables = buildTemplateVariables(context);
  const outcome = await dispatchTemplatedMessage(deps, {
    organizationId: context.organizationId,
    customerId: context.customerId,
    scope: context.jobId,
    jobId: context.jobId,
    type: 'APPOINTMENT_REMINDER',
    channel: 'SMS',
    to: context.customer.phone,
    from: context.company.fromPhone,
    template: await resolveTemplate(
      deps,
      context.organizationId,
      'APPOINTMENT_REMINDER',
      'SMS',
      defaultTemplate('APPOINTMENT_REMINDER', 'SMS'),
    ),
    variables,
    scheduledAt: context.job.scheduledStart,
  });
  return summarize('APPOINTMENT_REMINDER', [outcome]);
}

/**
 * `tech.en_route` — send an ETA notification SMS with the technician's name.
 */
export async function sendTechEnRoute(
  deps: CommunicationDeps,
  context: CommunicationContext,
): Promise<TriggerResult> {
  if (!context.customer.phone) {
    return { type: 'TECH_EN_ROUTE', outcomes: [], skipped: true, reason: 'no_phone' };
  }
  const variables = buildTemplateVariables(context);
  const outcome = await dispatchTemplatedMessage(deps, {
    organizationId: context.organizationId,
    customerId: context.customerId,
    scope: context.jobId,
    jobId: context.jobId,
    type: 'TECH_EN_ROUTE',
    channel: 'SMS',
    to: context.customer.phone,
    from: context.company.fromPhone,
    template: await resolveTemplate(
      deps,
      context.organizationId,
      'TECH_EN_ROUTE',
      'SMS',
      defaultTemplate('TECH_EN_ROUTE', 'SMS'),
    ),
    variables,
  });
  return summarize('TECH_EN_ROUTE', [outcome]);
}

/**
 * `job.completed` — send the follow-up ("How did we do? Reply to rate") SMS.
 */
export async function sendPostJobFollowup(
  deps: CommunicationDeps,
  context: CommunicationContext,
): Promise<TriggerResult> {
  if (!context.customer.phone) {
    return { type: 'POST_JOB_FOLLOWUP', outcomes: [], skipped: true, reason: 'no_phone' };
  }
  const variables = buildTemplateVariables(context);
  const outcome = await dispatchTemplatedMessage(deps, {
    organizationId: context.organizationId,
    customerId: context.customerId,
    scope: context.jobId,
    jobId: context.jobId,
    type: 'POST_JOB_FOLLOWUP',
    channel: 'SMS',
    to: context.customer.phone,
    from: context.company.fromPhone,
    template: await resolveTemplate(
      deps,
      context.organizationId,
      'POST_JOB_FOLLOWUP',
      'SMS',
      defaultTemplate('POST_JOB_FOLLOWUP', 'SMS'),
    ),
    variables,
  });
  return summarize('POST_JOB_FOLLOWUP', [outcome]);
}

/**
 * `job.completed + 3d` — send a review request with a link, but only if the
 * customer has not already left a review. Idempotency still guards against a
 * repeat send of the request itself.
 */
export async function sendReviewRequest(
  deps: CommunicationDeps,
  context: CommunicationContext,
): Promise<TriggerResult> {
  const hasReview = await deps.repo.hasReviewForCustomer(
    context.organizationId,
    context.customerId,
    context.job.completedAt ?? undefined,
  );
  if (hasReview) {
    return {
      type: 'REVIEW_REQUEST',
      outcomes: [],
      skipped: true,
      reason: 'review_already_received',
    };
  }
  if (!context.customer.phone) {
    return { type: 'REVIEW_REQUEST', outcomes: [], skipped: true, reason: 'no_phone' };
  }
  const variables = buildTemplateVariables(context);
  const outcome = await dispatchTemplatedMessage(deps, {
    organizationId: context.organizationId,
    customerId: context.customerId,
    scope: context.jobId,
    jobId: context.jobId,
    type: 'REVIEW_REQUEST',
    channel: 'SMS',
    to: context.customer.phone,
    from: context.company.fromPhone,
    template: await resolveTemplate(
      deps,
      context.organizationId,
      'REVIEW_REQUEST',
      'SMS',
      defaultTemplate('REVIEW_REQUEST', 'SMS'),
    ),
    variables,
  });
  const result = summarize('REVIEW_REQUEST', [outcome]);
  if (outcome.skipped) result.reason = 'already_sent';
  return result;
}

// ---------------------------------------------------------------------------
// Manual + inbound (inbox) helpers
// ---------------------------------------------------------------------------

export type SendManualMessageInput = {
  organizationId: string;
  customerId: string;
  jobId?: string | null;
  channel: CommunicationChannel;
  to: string;
  from: string | null;
  body: string;
  subject?: string | null;
  templateName?: string | null;
  variables?: TemplateVariables;
  /** Explicit scope to de-duplicate a repeated manual send (defaults to a unique nonce). */
  scope?: string;
};

/**
 * Staff-initiated message from the inbox composer. Manual sends are never
 * de-duplicated against event triggers: a unique scope is generated when one is
 * not supplied, so each send produces a fresh Communication record.
 */
export async function sendManualMessage(
  deps: CommunicationDeps,
  input: SendManualMessageInput,
): Promise<DispatchOutcome> {
  const scope =
    input.scope ?? `manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const template: ResolvedTemplate = {
    name: input.templateName ?? 'Manual',
    subject: input.subject ?? null,
    body: input.body,
  };
  return dispatchTemplatedMessage(deps, {
    organizationId: input.organizationId,
    customerId: input.customerId,
    scope,
    jobId: input.jobId ?? null,
    type: 'MANUAL',
    channel: input.channel,
    to: input.to,
    from: input.from,
    template,
    variables: input.variables ?? {},
  });
}

export type RecordInboundInput = {
  organizationId: string;
  customerId: string;
  jobId?: string | null;
  channel: CommunicationChannel;
  body: string;
  subject?: string | null;
  externalMessageId?: string | null;
  idempotencyKey?: string | null;
  type?: CommunicationType;
};

/**
 * Record a customer-originated message (e.g. an SMS reply) as an INBOUND
 * Communication so it surfaces in the inbox thread. Inbound messages are
 * persisted as already-delivered.
 */
export async function recordInboundMessage(
  deps: CommunicationDeps,
  input: RecordInboundInput,
): Promise<CommunicationRecord> {
  return deps.repo.createCommunication({
    organizationId: input.organizationId,
    customerId: input.customerId,
    jobId: input.jobId ?? null,
    channel: input.channel,
    direction: 'INBOUND',
    type: input.type ?? 'MANUAL',
    subject: input.subject ?? null,
    body: input.body,
    templateUsed: null,
    aiGenerated: false,
    externalMessageId: input.externalMessageId ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    externalStatus: SUCCEEDED_STATUS,
    status: SUCCEEDED_STATUS,
    statusMetadata: { read: false },
  });
}
