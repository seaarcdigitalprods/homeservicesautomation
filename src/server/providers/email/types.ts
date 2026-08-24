export type EmailAttachment = {
  filename?: string;
  content?: string | Buffer;
  /** URL of a hosted attachment (mutually exclusive with `content`). */
  path?: string;
  contentType?: string;
};

export type EmailSendParams = {
  from: string;
  to: string | string[];
  subject: string;
  /** HTML body. At least one of `html` / `text` should be provided. */
  html?: string;
  /** Plain-text body. */
  text?: string;
  replyTo?: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: EmailAttachment[];
  headers?: Record<string, string>;
  /**
   * Optional idempotency key. When the underlying provider supports it, a
   * repeated send with the same key is de-duplicated rather than re-dispatched.
   * Callers should still persist an idempotency record (see the external
   * idempotency knowledge base) for safe reconciliation across partial failures.
   */
  idempotencyKey?: string;
};

export type EmailSendResult = {
  /** Provider message identifier for the sent email. */
  id: string;
};

export interface EmailProvider {
  send(params: EmailSendParams): Promise<EmailSendResult>;
}
