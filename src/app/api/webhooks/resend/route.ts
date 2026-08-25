import { createWebhookStatusRepository } from '@/server/db/webhook-status-repository';
import { validateResendWebhookSignature } from '@/server/services/webhooks';

export const dynamic = 'force-dynamic';

/** Resend events that indicate the email will not be delivered. */
const FAILED_RESEND_EVENTS = new Set([
  'email.bounced',
  'email.complained',
  'email.failed',
  'email.suppressed',
]);

/**
 * Resend email webhook.
 *
 * Resend POSTs a Standard Webhooks-signed JSON payload for each delivery event
 * (delivery, open, click, bounce, complaint, failure, …). We verify the
 * `webhook-signature` against `RESEND_WEBHOOK_SECRET`, then update the matching
 * `Communication.externalStatus` — keyed by the Resend `email_id` carried on
 * `data.email_id`, which the dispatch engine persisted as `externalMessageId`.
 * Bounce/complaint/failure events also flip the internal lifecycle status to
 * `FAILED`.
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });

  const valid = validateResendWebhookSignature({
    secret: process.env.RESEND_WEBHOOK_SECRET ?? '',
    payload: rawBody,
    headers,
  });
  if (!valid) {
    return new Response('Forbidden', { status: 403 });
  }

  let event: { type?: string; data?: { email_id?: string } };
  try {
    event = JSON.parse(rawBody) as { type?: string; data?: { email_id?: string } };
  } catch {
    return new Response(null, { status: 200 });
  }

  const eventType = event.type ?? '';
  const emailId = event.data?.email_id ?? '';
  // Non-email events (contact/domain/suppression) carry no email_id to reconcile.
  if (!eventType.startsWith('email.') || !emailId) {
    return new Response(null, { status: 200 });
  }

  const externalStatus = eventType.slice('email.'.length).toUpperCase();
  const internalStatus = FAILED_RESEND_EVENTS.has(eventType) ? 'FAILED' : undefined;

  const repo = createWebhookStatusRepository();
  await repo.updateEmailStatus(emailId, {
    externalStatus,
    raw: event as unknown as Record<string, unknown>,
    status: internalStatus,
    statusMetadata: { emailEvent: eventType },
  });

  return new Response(null, { status: 200 });
}
