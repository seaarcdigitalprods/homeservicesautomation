import { getAIProvider } from '@/server/providers/ai';
import { getSmsProvider } from '@/server/providers/sms';
import { getVoiceProvider } from '@/server/providers/voice';
import { createLeadIngestionRepository, getTwilioAuthToken } from '@/server/db/lead-ingestion';
import {
  handleVoiceCallStart,
  handleVoiceGatherResult,
  type ScreeningDeps,
} from '@/server/services/lead-screening';
import {
  parseTwilioForm,
  twimlResponse,
  validateTwilioSignature,
} from '@/server/services/webhooks';

export const dynamic = 'force-dynamic';

/**
 * Twilio inbound-voice webhook.
 *
 * Twilio POSTs form-encoded fields here twice per qualifying call:
 *   1. On call start (no `SpeechResult`, no `leadId` on the action URL) — we
 *      resolve the org, create a qualifying Lead + CallLog, and return greeting
 *      TwiML that opens the first `<Gather input="speech">` turn.
 *   2. On each gather action callback (`SpeechResult` present, `leadId`/`step`
 *      carried on the action URL query string) — we transcribe, ask the AI to
 *      extract qualifying details, and branch to the next gather, an emergency
 *      dispatch, a polite decline, a slot offer, a confirmation, or a fallback.
 *
 * The request body is parsed into params for signature validation; `leadId` and
 * `step` travel on the URL query string (where Twilio signed them), so they are
 * read from the URL rather than the body.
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
  const from = params.From ?? '';
  const to = params.To ?? '';
  const speechResult = params.SpeechResult ?? '';

  const deps: ScreeningDeps = {
    ai: getAIProvider(),
    voice: getVoiceProvider(),
    sms: getSmsProvider(),
    repo: createLeadIngestionRepository(),
    webhookBaseUrl: process.env.TWILIO_VOICE_WEBHOOK_URL ?? '',
  };

  // The action URL carries leadId/step on the query string; their presence
  // distinguishes a gather callback from the initial call webhook.
  const query = new URL(request.url).searchParams;
  const leadId = query.get('leadId');

  if (leadId === null) {
    const result = await handleVoiceCallStart(deps, { callSid, from, to });
    return twimlResponse(result.twiml);
  }

  const result = await handleVoiceGatherResult(deps, {
    callSid,
    from,
    to,
    leadId,
    step: Number(query.get('step') ?? '1'),
    speechResult,
  });
  return twimlResponse(result.twiml);
}
