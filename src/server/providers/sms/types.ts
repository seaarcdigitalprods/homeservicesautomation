export type SmsSendParams = {
  to: string;
  body: string;
  /** Sender number; falls back to the provider's configured `TWILIO_PHONE_NUMBER`. */
  from?: string;
  mediaUrls?: string[];
  /**
   * Optional idempotency key. Twilio's Messages API does not support native
   * idempotency, so the provider accepts but does not forward this value;
   * callers must persist an idempotency record (see the external idempotency
   * knowledge base) to safely reconcile retries without duplicate sends.
   */
  idempotencyKey?: string;
};

export type SmsSendResult = {
  /** Twilio message SID. */
  sid: string;
  /** Twilio message status (e.g. `queued`, `sent`, `failed`). */
  status: string;
};

export interface SmsProvider {
  send(params: SmsSendParams): Promise<SmsSendResult>;
}
