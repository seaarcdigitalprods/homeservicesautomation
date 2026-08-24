export type VoiceGreetingParams = {
  /** Spoken greeting text. */
  message: string;
  /** Twilio voice name, e.g. `Polly.Joanna` or `man`. */
  voice?: string;
  /** BCP-47 language tag, e.g. `en-US`. */
  language?: string;
};

export type VoiceGatherParams = {
  /** Prompt spoken before speech input begins. */
  prompt: string;
  /** URL Twilio POSTs the gathered speech result to. */
  actionUrl?: string;
  /** HTTP method for the action callback. */
  method?: 'GET' | 'POST';
  /** Seconds of silence that ends speech input, or `auto`. */
  speechTimeout?: number | 'auto';
  /** Words/phrases to bias speech recognition toward. */
  hints?: string[];
  /** BCP-47 language tag for recognition, e.g. `en-US`. */
  language?: string;
  /** Voice for the spoken prompt. */
  voice?: string;
  /** Collect DTMF digits and end after this many are entered. */
  numDigits?: number;
  /** DTMF key that immediately ends input. */
  finishOnKey?: string;
};

/**
 * Voice provider for Phase 1. Generates TwiML strings for Twilio's
 * `<Gather input="speech">` flow (NOT ConversationRelay). Methods are
 * synchronous because they only produce XML strings with no external I/O.
 */
export interface VoiceProvider {
  generateGreetingTwiML(params: VoiceGreetingParams): string;
  generateGatherTwiML(params: VoiceGatherParams): string;
}
