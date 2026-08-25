import { getAIProvider } from '@/server/providers/ai';
import { getSmsProvider } from '@/server/providers/sms';
import { getVoiceProvider } from '@/server/providers/voice';
import { createLeadIngestionRepository, getTwilioAuthToken } from '@/server/db/lead-ingestion';
import { handleSmsInbound, type ScreeningDeps } from '@/server/services/lead-screening';
import {
  parseTwilioForm,
  twimlResponse,
  validateTwilioSignature,
} from '@/server/services/webhooks';

export const dynamic = 'force-dynamic';

/**
 * Twilio inbound-SMS webhook.
 *
 * Twilio POSTs `MessageSid`, `From`, `To`, and `Body` (form-encoded) for each
 * inbound text. We validate the signature, resolve the org, resume or create a
 * qualifying Lead, log the inbound message, ask the AI to screen the text, and
 * reply with a TwiML `<Message>` (the configured auto-reply message is used as
 * the final confirmation once the lead is qualified).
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

  const deps: ScreeningDeps = {
    ai: getAIProvider(),
    voice: getVoiceProvider(),
    sms: getSmsProvider(),
    repo: createLeadIngestionRepository(),
    webhookBaseUrl: process.env.TWILIO_VOICE_WEBHOOK_URL ?? '',
  };

  const result = await handleSmsInbound(deps, {
    messageSid: params.MessageSid ?? '',
    from: params.From ?? '',
    to: params.To ?? '',
    body: params.Body ?? '',
  });
  return twimlResponse(result.twiml);
}
