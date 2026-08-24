import { TestVoiceProvider } from './test';
import { TwilioVoiceProvider } from './twilio';
import type { VoiceProvider } from './types';

export * from './types';
export { TwilioVoiceProvider } from './twilio';
export { TestVoiceProvider } from './test';

let _voiceProvider: VoiceProvider | null = null;

/**
 * Lazily-initialized voice provider singleton. Test doubles are selected by
 * `NODE_ENV=test`; production uses the Twilio-backed implementation. The
 * provider only generates TwiML strings, so it needs no credentials — the
 * `TWILIO_VOICE_WEBHOOK_URL` is consumed by the webhook route handler when
 * building gather `actionUrl` values.
 */
export function getVoiceProvider(): VoiceProvider {
  if (!_voiceProvider) {
    if (process.env.NODE_ENV === 'test') {
      _voiceProvider = new TestVoiceProvider();
    } else {
      _voiceProvider = new TwilioVoiceProvider();
    }
  }
  return _voiceProvider;
}
