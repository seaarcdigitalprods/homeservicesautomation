import { Resend } from 'resend';
import type { CreateEmailOptions } from 'resend';

import type { EmailProvider, EmailSendParams, EmailSendResult } from './types';

/**
 * Resend-backed email provider. Forwards the optional `idempotencyKey` as the
 * `Idempotency-Key` request option so the Resend API de-duplicates repeated
 * sends with the same key.
 */
export class ResendProvider implements EmailProvider {
  private readonly client: Resend;

  constructor(apiKey: string) {
    this.client = new Resend(apiKey);
  }

  async send(params: EmailSendParams): Promise<EmailSendResult> {
    const { idempotencyKey, ...emailOptions } = params;

    const { data, error } = await this.client.emails.send(
      emailOptions as unknown as CreateEmailOptions,
      idempotencyKey ? { idempotencyKey } : undefined,
    );

    if (error || !data) {
      const message = error?.message ?? 'unknown Resend error';
      throw new Error(`Email send failed: ${message}`);
    }

    return { id: data.id };
  }
}
