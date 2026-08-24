import Twilio from 'twilio';

import type { SmsProvider, SmsSendParams, SmsSendResult } from './types';

export type TwilioSmsProviderConfig = {
  accountSid: string;
  authToken: string;
  fromNumber: string;
};

/**
 * Twilio-backed SMS provider. Sends messages via the Twilio Messages API and
 * returns the resulting SID and status. The optional `idempotencyKey` is
 * accepted for interface parity but not forwarded (see `types.ts`).
 */
export class TwilioSmsProvider implements SmsProvider {
  private readonly client: Twilio.Twilio;
  private readonly fromNumber: string;

  constructor(config: TwilioSmsProviderConfig) {
    // The `twilio` package exports a callable (not a class); invoking it
    // returns the fully-typed REST client.
    this.client = Twilio(config.accountSid, config.authToken);
    this.fromNumber = config.fromNumber;
  }

  async send(params: SmsSendParams): Promise<SmsSendResult> {
    const message = await this.client.messages.create({
      to: params.to,
      from: params.from ?? this.fromNumber,
      body: params.body,
      mediaUrl: params.mediaUrls,
    });

    return { sid: message.sid, status: message.status };
  }
}
