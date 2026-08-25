import { OpenAIProvider } from './openai';
import { TestAIProvider } from './test';
import type { AIProvider } from './types';

export * from './types';
export { OpenAIProvider } from './openai';
export { TestAIProvider, promptKey } from './test';

let _aiProvider: AIProvider | null = null;

/**
 * Lazily-initialized AI provider singleton. Test doubles are selected by
 * `NODE_ENV=test`; production uses the OpenAI-backed implementation reading
 * `OPENAI_API_KEY` (and optional `OPENAI_MODEL`) from the environment.
 */
export function getAIProvider(): AIProvider {
  if (!_aiProvider) {
    if (process.env.NODE_ENV === 'test') {
      _aiProvider = new TestAIProvider();
    } else {
      _aiProvider = new OpenAIProvider(
        process.env.OPENAI_API_KEY ?? '',
        process.env.OPENAI_MODEL,
      );
    }
  }
  return _aiProvider;
}
