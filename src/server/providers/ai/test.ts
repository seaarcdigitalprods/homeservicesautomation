import type {
  AICompletionParams,
  AICompletionResult,
  AIContentPart,
  AIProvider,
  AIStructuredCompletionParams,
} from './types';

/**
 * Deterministic string key for a message's content. Plain strings pass through
 * unchanged (so existing text-only prompt keys stay stable), and multimodal
 * part lists are serialized as their text parts joined with a newline plus an
 * `[image:<url>]` marker per image — enough for tests to register and assert
 * canned responses keyed by the exact prompt the service sends.
 */
function contentKey(content: string | AIContentPart[]): string {
  if (typeof content === 'string') return content;
  return content
    .map((part) => (part.type === 'text' ? part.text : `[image:${part.imageUrl}]`))
    .join('\n');
}

/**
 * Compute the exact response key {@link TestAIProvider} will look up for a
 * given message list. Exported so feature tests can register canned responses
 * keyed by the precise prompt the service sends, including multimodal turns.
 */
export function promptKey(messages: { content: string | AIContentPart[] }[]): string {
  return messages.map((message) => contentKey(message.content)).join('|');
}

/**
 * In-memory AI provider for tests. Callers register canned responses keyed by
 * the joined message content (mirrors the pattern from the provider-abstraction
 * knowledge base) and the provider returns them without any network I/O.
 *
 * Test doubles are constructor-based and env-independent: tests create and
 * inject the instance directly rather than relying on the factory.
 */
export class TestAIProvider implements AIProvider {
  private readonly responses = new Map<string, AICompletionResult>();

  /** Register a canned completion result for a given prompt key. */
  setResponse(key: string, result: AICompletionResult): void {
    this.responses.set(key, result);
  }

  async complete(params: AICompletionParams): Promise<AICompletionResult> {
    return this.responses.get(promptKey(params.messages)) ?? { content: '{}' };
  }

  async completeWithSchema<T>(params: AIStructuredCompletionParams<T>): Promise<T> {
    const result = await this.complete(params);
    return params.schema.parse(JSON.parse(result.content));
  }
}
