import type { EmailProvider, EmailSendParams, EmailSendResult } from './types';

/**
 * In-memory email provider for tests. Records every send in `sent` (most recent
 * last) and returns deterministic identifiers without any network I/O.
 *
 * Test doubles are constructor-based and env-independent: tests create and
 * inject the instance directly rather than relying on the factory.
 */
export class TestEmailProvider implements EmailProvider {
  readonly sent: EmailSendParams[] = [];

  async send(params: EmailSendParams): Promise<EmailSendResult> {
    this.sent.push(params);
    return { id: `test-email-${this.sent.length}` };
  }

  /** Test helper: the most recently sent email, if any. */
  get last(): EmailSendParams | undefined {
    return this.sent[this.sent.length - 1];
  }
}
