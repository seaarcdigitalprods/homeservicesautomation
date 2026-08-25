import { describe, expect, it } from 'vitest';

import {
  buildSmsTwiML,
  escapeXml,
  expectedTwilioSignature,
  parseTwilioForm,
  twimlResponse,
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
    expect(validateTwilioSignature({ authToken, signature, url: urlWithQuery, params })).toBe(true);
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
    expect(validateTwilioSignature({ authToken: '', signature: 'x', url, params })).toBe(false);
    expect(validateTwilioSignature({ authToken, signature: '', url, params })).toBe(false);
  });
});

describe('parseTwilioForm', () => {
  it('parses urlencoded form fields into a string record', () => {
    const params = parseTwilioForm('CallSid=CA1&From=%2B15559876543&SpeechResult=hello+world');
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
    expect(buildSmsTwiML('a & b')).toBe('<Response><Message>a &amp; b</Message></Response>');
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
