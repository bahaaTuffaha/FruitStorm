import OpenAI from 'openai';
import type { LLMConfig } from '../../types';
import { DEFAULT_LLM_CONFIG } from '../../types';

export interface ClientOptions {
  dangerouslyAllowBrowser?: boolean;
}

export function getClient(config: LLMConfig, options: ClientOptions = {}) {
  const baseURL = config.baseURL || DEFAULT_LLM_CONFIG.baseURL;

  const defaultHeaders: Record<string, string> = {};

  // OpenRouter requires these headers to correctly attribute usage
  if (baseURL.includes('openrouter.ai')) {
    defaultHeaders['HTTP-Referer'] = 'https://fruitstorm.app';
    defaultHeaders['X-Title'] = 'Fruitstorm';
  }

  return new OpenAI({
    baseURL,
    apiKey: config.apiKey || 'not-needed',
    dangerouslyAllowBrowser: options.dangerouslyAllowBrowser ?? false,
    defaultHeaders: Object.keys(defaultHeaders).length > 0 ? defaultHeaders : undefined,
  });
}
