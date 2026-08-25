import OpenAI from 'openai';
import { z } from 'zod';

import {
  AIParsingError,
  type AICompletionParams,
  type AICompletionResult,
  type AIContentPart,
  type AIMessage,
  type AIProvider,
  type AIStructuredCompletionParams,
} from './types';

const DEFAULT_MODEL = 'gpt-4o';

type ParseSuccess<T> = { ok: true; value: T };
type ParseFailure = { ok: false; error: unknown };
type ParseOutcome<T> = ParseSuccess<T> | ParseFailure;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function jsonInstruction(jsonSchema: unknown): string {
  return [
    'Respond with a single JSON object that conforms to the JSON Schema below.',
    'Output only valid JSON — no markdown fences, no commentary, no trailing text.',
    `JSON Schema: ${JSON.stringify(jsonSchema)}`,
  ].join('\n');
}

/** Prepend a system message instructing the model to emit schema-conformant JSON. */
function withJsonInstruction(params: AICompletionParams, jsonSchema: unknown): AICompletionParams {
  const instruction: AIMessage = { role: 'system', content: jsonInstruction(jsonSchema) };
  return { ...params, messages: [instruction, ...params.messages] };
}

/**
 * Map the provider-agnostic message content onto the OpenAI content shape:
 * plain strings pass through, and multimodal part lists become OpenAI
 * `text` / `image_url` content parts so vision-capable models (e.g. gpt-4o)
 * can read uploaded photos.
 */
function toOpenAIContent(
  content: string | AIContentPart[],
): string | OpenAI.ChatCompletionContentPart[] {
  if (typeof content === 'string') return content;
  return content.map((part) => {
    if (part.type === 'text') {
      return { type: 'text' as const, text: part.text };
    }
    const image_url: OpenAI.ChatCompletionContentPartImage.ImageURL = {
      url: part.imageUrl,
      ...(part.detail ? { detail: part.detail } : {}),
    };
    return { type: 'image_url' as const, image_url };
  });
}

/** Append the failed output and a corrective user message for the retry attempt. */
function withRetryCorrection(
  params: AICompletionParams,
  badOutput: string,
  error: unknown,
): AICompletionParams {
  const assistant: AIMessage = { role: 'assistant', content: badOutput };
  const correction: AIMessage = {
    role: 'user',
    content: [
      `Your previous response could not be parsed: ${errorMessage(error)}.`,
      'Respond again with only valid JSON matching the schema.',
    ].join(' '),
  };
  return { ...params, messages: [...params.messages, assistant, correction] };
}

function tryParse<T>(content: string, schema: z.ZodType<T>): ParseOutcome<T> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    return { ok: false, error };
  }

  const result = schema.safeParse(parsed);
  if (result.success) {
    return { ok: true, value: result.data };
  }
  return { ok: false, error: result.error };
}

/**
 * OpenAI-backed AI provider. Uses the chat completions API for raw text and
 * prompt-anchored JSON for structured output (parsed and validated with Zod,
 * with a single retry on validation failure).
 */
export class OpenAIProvider implements AIProvider {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(apiKey: string, model: string = DEFAULT_MODEL) {
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async complete(params: AICompletionParams): Promise<AICompletionResult> {
    const request: OpenAI.ChatCompletionCreateParamsNonStreaming = {
      model: this.model,
      messages: params.messages.map((message) => ({
        role: message.role,
        content: toOpenAIContent(message.content),
      })) as OpenAI.ChatCompletionMessageParam[],
      ...(params.temperature !== undefined && { temperature: params.temperature }),
      ...(params.maxTokens !== undefined && { max_tokens: params.maxTokens }),
    };

    const completion = await this.client.chat.completions.create(request);
    const content = completion.choices[0]?.message?.content ?? '';

    return { content };
  }

  async completeWithSchema<T>(params: AIStructuredCompletionParams<T>): Promise<T> {
    const jsonSchema = z.toJSONSchema(params.schema);
    const base: AICompletionParams = {
      messages: params.messages,
      ...(params.temperature !== undefined && { temperature: params.temperature }),
      ...(params.maxTokens !== undefined && { maxTokens: params.maxTokens }),
    };

    const first = await this.complete(withJsonInstruction(base, jsonSchema));
    const firstAttempt = tryParse(first.content, params.schema);
    if (firstAttempt.ok) {
      return firstAttempt.value;
    }

    const retry = await this.complete(
      withRetryCorrection(withJsonInstruction(base, jsonSchema), first.content, firstAttempt.error),
    );
    const retryAttempt = tryParse(retry.content, params.schema);
    if (retryAttempt.ok) {
      return retryAttempt.value;
    }

    throw new AIParsingError(first.content, retry.content, retryAttempt.error);
  }
}
