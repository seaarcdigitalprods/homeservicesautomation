import { describe, expect, it } from 'vitest';

import {
  buildSmsTwiML,
  escapeXml,
  expectedTwilioSignature,
  parseTwilioForm,
  signResendWebhook,
  twimlResponse,
  validateResendWebhookSignature,
  validateTwilioSignature,
} from './webhooks';

describe('validateTwilioSignature', () => {
  const authToken = 'test-auth-token';
  const url = 'https://example.test/api/webhooks/twilio/sms';
  const params = {
    MessageSid: 'SM123',
    From: '+15559876543',
    To: '+15551234567',
    Body: 'Hi there',
  };

  it('accepts a signature minted from the same secret, url, and params', () => {
    const signature = expectedTwilioSignature({ authToken, url, params });
    expect(validateTwilioSignature({ authToken, signature, url, params })).toBe(true);
  });

  it('accepts a signature when the url carries a query string', () => {
    const urlWithQuery = `${url}?leadId=lead-1&step=2`;
    const signature = expectedTwilioSignature({ authToken, url: urlWithQuery, params });
    expect(
      validateTwilioSignature({ authToken, signature, url: urlWithQuery, params }),
    ).toBe(true);
  });

  it('rejects a signature minted with a different auth token', () => {
    const signature = expectedTwilioSignature({ authToken: 'wrong-secret', url, params });
    expect(validateTwilioSignature({ authToken, signature, url, params })).toBe(false);
  });

  it('rejects a tampered body parameter', () => {
    const signature = expectedTwilioSignature({ authToken, url, params });
    expect(
      validateTwilioSignature({
        authToken,
        signature,
        url,
        params: { ...params, Body: 'tampered' },
      }),
    ).toBe(false);
  });

  it('rejects when the auth token or signature is missing', () => {
    expect(validateTwilioSignature({ authToken: '', signature: 'x', url, params })).toBe(
      false,
    );
    expect(validateTwilioSignature({ authToken, signature: '', url, params })).toBe(
      false,
    );
  });
});

describe('parseTwilioForm', () => {
  it('parses urlencoded form fields into a string record', () => {
    const params = parseTwilioForm(
      'CallSid=CA1&From=%2B15559876543&SpeechResult=hello+world',
    );
    expect(params.CallSid).toBe('CA1');
    expect(params.From).toBe('+15559876543');
    expect(params.SpeechResult).toBe('hello world');
  });

  it('returns an empty record for an empty body', () => {
    expect(parseTwilioForm('')).toEqual({});
  });
});

describe('TwiML helpers', () => {
  it('buildSmsTwiML escapes XML special characters in the body', () => {
    expect(buildSmsTwiML('a & b')).toBe(
      '<Response><Message>a &amp; b</Message></Response>',
    );
    expect(buildSmsTwiML('a < b > c')).toContain('&lt;');
    expect(buildSmsTwiML('a < b > c')).toContain('&gt;');
  });

  it('escapeXml escapes all five XML entities', () => {
    expect(escapeXml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&apos;');
  });

  it('twimlResponse returns text/xml with the provided status', () => {
    const res = twimlResponse('<Response/>');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/xml');
    expect(twimlResponse('<Response/>', 403).status).toBe(403);
  });
});

describe('validateResendWebhookSignature', () => {
  // A base64-encoded signing secret (optionally prefixed with `whsec_`).
  const secret = Buffer.from('resend-webhook-test-secret').toString('base64');
  const messageId = 'msg_abc123';
  const timestamp = Math.floor(new Date('2026-08-25T15:00:00Z').getTime() / 1000);
  const payload = JSON.stringify({
    type: 'email.delivered',
    data: { email_id: 're_123', created_at: '2026-08-25T15:00:00Z' },
  });
  const now = new Date(timestamp * 1000);

  function signedHeaders(
    overrides: Partial<Record<string, string>> = {},
  ): Record<string, string> {
    const signature = signResendWebhook({ secret, messageId, timestamp, payload });
    return {
      'webhook-id': messageId,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': signature,
      ...overrides,
    };
  }

  it('accepts a signature minted from the same secret, id, timestamp, and payload', () => {
    expect(
      validateResendWebhookSignature({ secret, payload, headers: signedHeaders(), now }),
    ).toBe(true);
  });

  it('accepts the whsec_ secret prefix and lowercased headers', () => {
    const prefixedSecret = `whsec_${secret}`;
    const signature = signResendWebhook({
      secret: prefixedSecret,
      messageId,
      timestamp,
      payload,
    });
    const headers = {
      'Webhook-Id': messageId,
      'WEBHOOK-TIMESTAMP': String(timestamp),
      'webhook-Signature': signature,
    };
    expect(
      validateResendWebhookSignature({ secret: prefixedSecret, payload, headers, now }),
    ).toBe(true);
  });

  it('rejects a signature minted with a different secret', () => {
    const wrongSecret = Buffer.from('a-completely-different-secret').toString('base64');
    const signature = signResendWebhook({
      secret: wrongSecret,
      messageId,
      timestamp,
      payload,
    });
    expect(
      validateResendWebhookSignature({
        secret,
        payload,
        headers: signedHeaders({ 'webhook-signature': signature }),
        now,
      }),
    ).toBe(false);
  });

  it('rejects a tampered payload', () => {
    const tampered = JSON.stringify({
      type: 'email.bounced',
      data: { email_id: 're_123' },
    });
    expect(
      validateResendWebhookSignature({
        secret,
        payload: tampered,
        headers: signedHeaders(),
        now,
      }),
    ).toBe(false);
  });

  it('rejects when a required header is missing', () => {
    expect(
      validateResendWebhookSignature({
        secret,
        payload,
        headers: { 'webhook-id': messageId, 'webhook-timestamp': String(timestamp) },
        now,
      }),
    ).toBe(false);
    expect(validateResendWebhookSignature({ secret, payload, headers: {}, now })).toBe(
      false,
    );
  });

  it('rejects an empty secret', () => {
    expect(
      validateResendWebhookSignature({
        secret: '',
        payload,
        headers: signedHeaders(),
        now,
      }),
    ).toBe(false);
  });

  it('rejects a timestamp older than the tolerance window (replay)', () => {
    const staleTimestamp = timestamp - 6 * 60; // 6 minutes ago (tolerance is 5).
    const signature = signResendWebhook({
      secret,
      messageId,
      timestamp: staleTimestamp,
      payload,
    });
    expect(
      validateResendWebhookSignature({
        secret,
        payload,
        headers: {
          'webhook-id': messageId,
          'webhook-timestamp': String(staleTimestamp),
          'webhook-signature': signature,
        },
        now,
      }),
    ).toBe(false);
  });

  it('rejects a timestamp too far in the future', () => {
    const futureTimestamp = timestamp + 6 * 60;
    const signature = signResendWebhook({
      secret,
      messageId,
      timestamp: futureTimestamp,
      payload,
    });
    expect(
      validateResendWebhookSignature({
        secret,
        payload,
        headers: {
          'webhook-id': messageId,
          'webhook-timestamp': String(futureTimestamp),
          'webhook-signature': signature,
        },
        now,
      }),
    ).toBe(false);
  });

  it('rejects a signature with an unsupported version prefix', () => {
    const badSignature = signResendWebhook({
      secret,
      messageId,
      timestamp,
      payload,
    }).replace('v1', 'v2');
    expect(
      validateResendWebhookSignature({
        secret,
        payload,
        headers: signedHeaders({ 'webhook-signature': badSignature }),
        now,
      }),
    ).toBe(false);
  });
});
