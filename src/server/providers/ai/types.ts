import type { z } from 'zod';

/**
 * A single message in a chat-style completion request. Roles mirror the
 * OpenAI chat-completion message roles so the abstraction maps cleanly to the
 * underlying provider without leaking SDK types into feature code.
 */
export type AIMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type AICompletionParams = {
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
};

export type AICompletionResult = {
  content: string;
};

/**
 * Completion request that additionally carries a Zod schema describing the
 * expected structured output. `T` is bound to the schema's output type so the
 * resolved value is statically typed for callers.
 */
export type AIStructuredCompletionParams<T> = AICompletionParams & {
  schema: z.ZodType<T>;
};

export interface AIProvider {
  /** Raw text completion. Returns the model's free-form response content. */
  complete(params: AICompletionParams): Promise<AICompletionResult>;

  /**
   * Structured completion. The provider instructs the model to return JSON
   * conforming to `schema`, parses the response, and validates it. Implementations
   * retry once on a parse/schema-validation failure before throwing.
   */
  completeWithSchema<T>(params: AIStructuredCompletionParams<T>): Promise<T>;
}

/**
 * Thrown when a structured completion cannot be parsed into the requested
 * schema after the single retry. Carries both outputs so callers can log the
 * raw model responses for debugging.
 */
export class AIParsingError extends Error {
  readonly originalOutput: string;
  readonly retryOutput?: string;
  readonly zodError?: unknown;

  constructor(originalOutput: string, retryOutput: string | undefined, zodError: unknown) {
    super('AI parsing failed after 1 retry');
    this.name = 'AIParsingError';
    this.originalOutput = originalOutput;
    this.retryOutput = retryOutput;
    this.zodError = zodError;
  }
}
