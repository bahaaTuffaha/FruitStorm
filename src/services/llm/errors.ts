import { getErrorMessage, getErrorStatus } from '../../lib/errors';

export type LLMErrorType =
  | 'context'
  | 'connection'
  | 'auth'
  | 'model'
  | 'rate'
  | 'empty'
  | 'unknown';

export interface FriendlyLLMError {
  type: LLMErrorType;
  message: string;
  original?: unknown;
}

export function classifyError(err: unknown, model: string): FriendlyLLMError {
  const raw = getErrorMessage(err);
  const msg = raw.toLowerCase();
  const status = getErrorStatus(err);

  if (
    msg.includes('context') ||
    msg.includes('token') ||
    msg.includes('maximum context') ||
    msg.includes('exceeded') ||
    msg.includes('too long') ||
    msg.includes('input too long')
  ) {
    return {
      type: 'context',
      message: `The model ran out of context (too much history). Try a model with a larger context window (e.g. 32k+), or finalize with fewer phases.`,
      original: err,
    };
  }

  if (
    msg.includes('connect') ||
    msg.includes('network') ||
    msg.includes('fetch failed') ||
    msg.includes('refused') ||
    msg.includes('econnrefused') ||
    msg.includes('cors') ||
    status === 0
  ) {
    return {
      type: 'connection',
      message: `Could not connect to the LLM server. Is it running? Check Base URL in Settings (e.g. http://localhost:11434/v1 for Ollama).`,
      original: err,
    };
  }

  if (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid api key') ||
    msg.includes('authentication')
  ) {
    return {
      type: 'auth',
      message: 'Authentication failed. Please check your API key (or leave it empty for most local servers).',
      original: err,
    };
  }

  if (msg.includes('404') || msg.includes('model') || msg.includes('not found')) {
    return {
      type: 'model',
      message: `Model "${model || 'unknown'}" was not found. Pull the model in Ollama / check the exact name in Settings.`,
      original: err,
    };
  }

  if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')) {
    return {
      type: 'rate',
      message: 'Rate limit reached. Wait a few seconds and try again.',
      original: err,
    };
  }

  if (msg.includes('empty') || msg.includes('short report')) {
    return {
      type: 'empty',
      message: 'The LLM returned an empty or unusable response.',
      original: err,
    };
  }

  return {
    type: 'unknown',
    message: raw || 'An unexpected error occurred while talking to the LLM.',
    original: err,
  };
}

export function getFriendlyMessage(err: unknown, model: string): string {
  return classifyError(err, model).message;
}