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
