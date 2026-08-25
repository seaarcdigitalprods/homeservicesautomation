import type { VoiceGatherParams, VoiceGreetingParams, VoiceProvider } from './types';

const DEFAULT_VOICE = 'Polly.Joanna';
const DEFAULT_LANGUAGE = 'en-US';

/** Escape a value for safe inclusion in XML text or attribute values. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Twilio-backed voice provider. Generates TwiML strings directly (no SDK or
 * network I/O) for Phase 1's `<Gather input="speech">` call-handling flow.
 */
export class TwilioVoiceProvider implements VoiceProvider {
  generateGreetingTwiML(params: VoiceGreetingParams): string {
    const voice = params.voice ?? DEFAULT_VOICE;
    const language = params.language ?? DEFAULT_LANGUAGE;
    return (
      `<Response>` +
      `<Say voice="${escapeXml(voice)}" language="${escapeXml(language)}">` +
      escapeXml(params.message) +
      `</Say>` +
      `</Response>`
    );
  }

  generateGatherTwiML(params: VoiceGatherParams): string {
    const voice = params.voice ?? DEFAULT_VOICE;
    const language = params.language ?? DEFAULT_LANGUAGE;

    const attributes = [`input="speech"`];
    if (params.actionUrl) {
      attributes.push(`action="${escapeXml(params.actionUrl)}"`);
    }
    attributes.push(`method="${params.method ?? 'POST'}"`);
    attributes.push(`speechTimeout="${params.speechTimeout ?? 'auto'}"`);
    attributes.push(`language="${escapeXml(language)}"`);
    if (params.hints && params.hints.length > 0) {
      attributes.push(`hints="${escapeXml(params.hints.join(', '))}"`);
    }
    if (params.numDigits) {
      attributes.push(`numDigits="${params.numDigits}"`);
    }
    if (params.finishOnKey) {
      attributes.push(`finishOnKey="${escapeXml(params.finishOnKey)}"`);
    }

    return (
      `<Response>` +
      `<Gather ${attributes.join(' ')}>` +
      `<Say voice="${escapeXml(voice)}" language="${escapeXml(language)}">` +
      escapeXml(params.prompt) +
      `</Say>` +
      `</Gather>` +
      `</Response>`
    );
  }
}
