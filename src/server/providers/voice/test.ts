import type { VoiceGatherParams, VoiceGreetingParams, VoiceProvider } from './types';

/** Escape a value for safe inclusion in XML text (kept local to avoid coupling). */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * In-memory voice provider for tests. Records every greeting/gather call and
 * returns minimal valid TwiML without any external I/O.
 *
 * Test doubles are constructor-based and env-independent: tests create and
 * inject the instance directly rather than relying on the factory.
 */
export class TestVoiceProvider implements VoiceProvider {
  readonly greetings: VoiceGreetingParams[] = [];
  readonly gathers: VoiceGatherParams[] = [];

  generateGreetingTwiML(params: VoiceGreetingParams): string {
    this.greetings.push(params);
    return `<Response><Say>${escapeXml(params.message)}</Say></Response>`;
  }

  generateGatherTwiML(params: VoiceGatherParams): string {
    this.gathers.push(params);
    return `<Response><Gather input="speech"><Say>${escapeXml(params.prompt)}</Say></Gather></Response>`;
  }
}
