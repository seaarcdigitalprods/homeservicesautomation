import { ResendProvider } from './resend';
import { TestEmailProvider } from './test';
import type { EmailProvider } from './types';

export * from './types';
export { ResendProvider } from './resend';
export { TestEmailProvider } from './test';

let _emailProvider: EmailProvider | null = null;

/**
 * Lazily-initialized email provider singleton. Test doubles are selected by
 * `NODE_ENV=test`; production uses the Resend-backed implementation reading
 * `RESEND_API_KEY` from the environment. `EMAIL_FROM` provides the default
 * sender address consumed by feature code when building send parameters.
 */
export function getEmailProvider(): EmailProvider {
  if (!_emailProvider) {
    if (process.env.NODE_ENV === 'test') {
      _emailProvider = new TestEmailProvider();
    } else {
      _emailProvider = new ResendProvider(process.env.RESEND_API_KEY ?? '');
    }
  }
  return _emailProvider;
}
