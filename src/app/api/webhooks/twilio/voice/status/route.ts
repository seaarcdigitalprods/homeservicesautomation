import { getTwilioAuthToken } from '@/server/db/lead-ingestion';
import { createWebhookStatusRepository } from '@/server/db/webhook-status-repository';
import { parseTwilioForm, validateTwilioSignature } from '@/server/services/webhooks';

export const dynamic = 'force-dynamic';

/**
 * Twilio voice call-status webhook.
 *
 * Twilio POSTs `CallSid` + `CallStatus` (initiated, ringing, in-progress,
 * completed, busy, failed, no-answer, …) here as a form-encoded status callback
 * (separate from the inbound-voice TwiML webhook). We validate the signature,
 * then update the matching `CallLog`: the latest `CallStatus` is recorded on the
 * `outcome` field (the model has no dedicated call-status column) and
 * `CallDuration` is persisted on `durationSeconds` when present.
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

  const callSid = params.CallSid ?? '';
  const callStatus = params.CallStatus ?? '';
  if (!callSid) {
    return new Response(null, { status: 200 });
  }

  const callDuration = params.CallDuration ? Number(params.CallDuration) : null;
  const durationSeconds =
    callDuration !== null && Number.isFinite(callDuration) ? callDuration : null;

  const repo = createWebhookStatusRepository();
  await repo.updateCallStatus(callSid, {
    callStatus,
    durationSeconds,
    raw: params,
  });

  return new Response(null, { status: 200 });
}
