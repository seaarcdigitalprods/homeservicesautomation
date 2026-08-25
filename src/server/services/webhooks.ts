import { createHmac, timingSafeEqual } from 'node:crypto';

import Twilio from 'twilio';

import type { LeadScreeningRepository, OrgContext } from './lead-screening';

/**
 * Shared utilities for Twilio webhook route handlers.
 *
 * Webhook requests originate from Twilio (no authenticated user session), so
 * these helpers are intentionally free of any tenant-transaction coupling: the
 * {@link LeadScreeningRepository} supplied by the caller owns all persistence
 * and is responsible for running inside an ingestion-scoped transaction.
 */

/** Escape a value for safe inclusion in XML text or attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Validate that a request was signed by Twilio. Twilio signs form-encoded
 * webhook bodies by hashing the request URL concatenated with the sorted
 * `key=value` form parameters, so callers must parse the raw body into a
 * parameter record before validating.
 *
 * The `url` must be the exact URL Twilio posted to (including query string and
 * the protocol/host Twilio used). When running behind a proxy, ensure the
 * route reconstructs the public-facing URL rather than trusting the inbound
 * `http://` hop.
 */
export function validateTwilioSignature(args: {
  authToken: string;
  signature: string;
  url: string;
  params: Record<string, string>;
}): boolean {
  if (!args.authToken || !args.signature) {
    return false;
  }
  return Twilio.validateRequest(args.authToken, args.signature, args.url, args.params);
}

/**
 * Compute the expected Twilio signature for a request. Exposed so tests can
 * mint valid signatures without reaching into the Twilio SDK directly.
 */
export function expectedTwilioSignature(args: {
  authToken: string;
  url: string;
  params: Record<string, string>;
}): string {
  return Twilio.getExpectedTwilioSignature(args.authToken, args.url, args.params);
}

/**
 * Parse a raw `application/x-www-form-urlencoded` webhook body into a string
 * record. Twilio posts all webhook payloads (voice and messaging) as form
 * bodies, including any query parameters carried on the action URL.
 */
export function parseTwilioForm(rawBody: string): Record<string, string> {
  const params = new URLSearchParams(rawBody);
  const result: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    result[key] = value;
  }
  return result;
}

/**
 * Resolve the organization context for an inbound phone number. Delegates to
 * the repository's privileged lookup so route handlers stay thin and the
 * persistence boundary stays in one place. Returns `null` when no active
 * Twilio number matches (e.g. an unconfigured or inactive number).
 */
export async function resolveOrgFromPhoneNumber(
  phoneNumber: string,
  repository: LeadScreeningRepository,
): Promise<OrgContext | null> {
  return repository.resolveOrgByInboundNumber(phoneNumber);
}

/** Build a TwiML Messaging response that replies with a single SMS body. */
export function buildSmsTwiML(body: string): string {
  return `<Response><Message>${escapeXml(body)}</Message></Response>`;
}

/** Build an empty TwiML response (acknowledge the webhook without replying). */
export function buildEmptyTwiML(): string {
  return '<Response/>';
}

/**
 * Return a `Response` carrying TwiML with the correct XML content type. Twilio
 * expects `text/xml` (or `application/xml`) for webhook responses.
 */
export function twimlResponse(twiml: string, status: number = 200): Response {
  return new Response(twiml, {
    status,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
  });
}

// ---------------------------------------------------------------------------
// Resend (email) webhook signature validation
// ---------------------------------------------------------------------------

/**
 * Default replay-tolerance window for Resend webhooks, in seconds. Resend signs
 * callbacks with the [Standard Webhooks](https://standardwebhooks.com/) scheme
 * (the same one Svix/`standardwebhooks` use): an HMAC-SHA256 over
 * `<webhook-id>.<webhook-timestamp>.<raw-body>`, carried on the
 * `webhook-signature` header as space-separated `v1,<base64>` tokens.
 */
export const RESEND_WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

/** Prefix that may precede a base64-encoded Resend webhook signing secret. */
const RESEND_SECRET_PREFIX = 'whsec_';

/**
 * Decode a Resend webhook signing secret into the raw HMAC key bytes. The secret
 * is base64-encoded and may carry an optional `whsec_` prefix (mirrors the
 * `standardwebhooks` constructor).
 */
function decodeResendSecret(secret: string): Buffer {
  const trimmed = secret.startsWith(RESEND_SECRET_PREFIX)
    ? secret.slice(RESEND_SECRET_PREFIX.length)
    : secret;
  return Buffer.from(trimmed, 'base64');
}

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Validate that a Resend webhook callback was signed with the configured secret.
 * Implements the Standard Webhooks verification:
 *   1. Require `webhook-id`, `webhook-timestamp`, and `webhook-signature` headers.
 *   2. Reject timestamps outside the tolerance window (replay protection).
 *   3. Recompute `base64(HMAC-SHA256(secret, "<id>.<timestamp>.<payload>"))` and
 *      compare it timing-safely against each `v1,` signature on the header.
 *
 * `payload` must be the exact raw request body (bytes preserved). `headers` may
 * use any casing — keys are lowercased internally.
 */
export function validateResendWebhookSignature(args: {
  secret: string;
  payload: string;
  headers: Record<string, string>;
  toleranceSeconds?: number;
  /** Injected clock for deterministic replay-window tests. */
  now?: Date;
}): boolean {
  if (!args.secret) return false;

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(args.headers)) {
    headers[key.toLowerCase()] = value;
  }

  const msgId = headers['webhook-id'];
  const msgTimestamp = headers['webhook-timestamp'];
  const msgSignature = headers['webhook-signature'];
  if (!msgId || !msgTimestamp || !msgSignature) return false;

  const now = Math.floor((args.now ?? new Date()).getTime() / 1000);
  const timestamp = Number.parseInt(msgTimestamp, 10);
  if (Number.isNaN(timestamp)) return false;
  const tolerance = args.toleranceSeconds ?? RESEND_WEBHOOK_TOLERANCE_SECONDS;
  if (now - timestamp > tolerance || timestamp - now > tolerance) return false;

  const key = decodeResendSecret(args.secret);
  const toSign = `${msgId}.${msgTimestamp}.${args.payload}`;
  const expected = createHmac('sha256', key).update(toSign).digest('base64');

  for (const versionedSignature of msgSignature.split(' ')) {
    const [version, signature] = versionedSignature.split(',');
    if (version !== 'v1' || !signature) continue;
    if (safeEqual(signature, expected)) return true;
  }
  return false;
}

/**
 * Compute the `v1,<base64>` signature for a Resend webhook payload. Exposed so
 * tests can mint valid signatures without depending on the `standardwebhooks`
 * runtime — mirroring {@link expectedTwilioSignature}.
 */
export function signResendWebhook(args: {
  secret: string;
  messageId: string;
  /** Unix-seconds timestamp (the value placed on the `webhook-timestamp` header). */
  timestamp: number;
  payload: string;
}): string {
  const key = decodeResendSecret(args.secret);
  const toSign = `${args.messageId}.${args.timestamp}.${args.payload}`;
  const signature = createHmac('sha256', key).update(toSign).digest('base64');
  return `v1,${signature}`;
}
