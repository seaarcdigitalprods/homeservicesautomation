import type {
  AICompletionParams,
  AICompletionResult,
  AIProvider,
  AIStructuredCompletionParams,
} from './types';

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
    const key = params.messages.map((message) => message.content).join('|');
    return this.responses.get(key) ?? { content: '{}' };
  }

  async completeWithSchema<T>(params: AIStructuredCompletionParams<T>): Promise<T> {
    const result = await this.complete(params);
    return params.schema.parse(JSON.parse(result.content));
  }
}
