import { TestSmsProvider } from './test';
import { TwilioSmsProvider } from './twilio';
import type { SmsProvider } from './types';

export * from './types';
export { TwilioSmsProvider } from './twilio';
export type { TwilioSmsProviderConfig } from './twilio';
export { TestSmsProvider } from './test';

let _smsProvider: SmsProvider | null = null;

/**
 * Lazily-initialized SMS provider singleton. Test doubles are selected by
 * `NODE_ENV=test`; production uses the Twilio-backed implementation reading
 * `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_PHONE_NUMBER` from
 * the environment.
 */
export function getSmsProvider(): SmsProvider {
  if (!_smsProvider) {
    if (process.env.NODE_ENV === 'test') {
      _smsProvider = new TestSmsProvider();
    } else {
      _smsProvider = new TwilioSmsProvider({
        accountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
        authToken: process.env.TWILIO_AUTH_TOKEN ?? '',
        fromNumber: process.env.TWILIO_PHONE_NUMBER ?? '',
      });
    }
  }
  return _smsProvider;
}
