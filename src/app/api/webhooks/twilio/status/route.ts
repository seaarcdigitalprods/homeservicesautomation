import { getTwilioAuthToken } from '@/server/db/lead-ingestion';
import { createWebhookStatusRepository } from '@/server/db/webhook-status-repository';
import { parseTwilioForm, validateTwilioSignature } from '@/server/services/webhooks';

export const dynamic = 'force-dynamic';

/** Twilio SMS statuses that indicate permanent failure of the delivery. */
const FAILED_SMS_STATUSES = new Set(['failed', 'undelivered']);

/**
 * Twilio SMS delivery-status webhook.
 *
 * Twilio POSTs `MessageSid` + `MessageStatus` (queued, sent, delivered, failed,
 * undelivered, …) here as a form-encoded status callback. We validate the
 * signature, then update the matching `Communication.externalStatus` (keyed by
 * the Twilio MessageSid stored as `externalMessageId`). Permanent failures also
 * flip the internal lifecycle status to `FAILED`.
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const params = parseTwilioForm(rawBody);

  const valid = validateTwilioSignature({
    authToken: getTwilioAuthToken(),
    signature: request.headers.get('x-twilio-signature') ?? '',
    url: request.url,
    params,
  });
  if (!valid) {
    return new Response('Forbidden', { status: 403 });
  }

  const messageSid = params.MessageSid ?? '';
  const messageStatus = params.MessageStatus ?? '';
  if (!messageSid) {
    // Nothing to reconcile — acknowledge so Twilio does not retry.
    return new Response(null, { status: 200 });
  }

  const internalStatus = FAILED_SMS_STATUSES.has(messageStatus.toLowerCase())
    ? 'FAILED'
    : undefined;

  const repo = createWebhookStatusRepository();
  await repo.updateSmsStatus(messageSid, {
    externalStatus: messageStatus,
    raw: params,
    status: internalStatus,
    statusMetadata: { smsStatus: messageStatus },
  });

  return new Response(null, { status: 200 });
}
