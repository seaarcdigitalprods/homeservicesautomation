import type { SmsProvider, SmsSendParams, SmsSendResult } from './types';

/**
 * In-memory SMS provider for tests. Records every send in `sent` (most recent
 * last) and returns deterministic identifiers without any network I/O.
 *
 * Test doubles are constructor-based and env-independent: tests create and
 * inject the instance directly rather than relying on the factory.
 */
export class TestSmsProvider implements SmsProvider {
  readonly sent: SmsSendParams[] = [];

  async send(params: SmsSendParams): Promise<SmsSendResult> {
    this.sent.push(params);
    return { sid: `test-sms-${this.sent.length}`, status: 'queued' };
  }

  /** Test helper: the most recently sent message, if any. */
  get last(): SmsSendParams | undefined {
    return this.sent[this.sent.length - 1];
  }
}
