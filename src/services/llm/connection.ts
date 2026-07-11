import type { LLMConfig } from '../../types';
import { DEFAULT_LLM_CONFIG } from '../../types';
import { getClient } from './client';
import { classifyError } from './errors';
import { CONNECTION_TEST_PROMPT } from './prompts';

export async function testLLMConnection(config: LLMConfig): Promise<{ ok: boolean; message: string }> {
  try {
    const client = getClient(config, { dangerouslyAllowBrowser: true });
    const res = await client.chat.completions.create({
      model: config.model || DEFAULT_LLM_CONFIG.model,
      messages: [{ role: 'user', content: CONNECTION_TEST_PROMPT }],
      max_tokens: 5,
      temperature: 0,
    });
    const reply = res.choices[0]?.message?.content?.trim() ?? '';
    return { ok: true, message: reply || 'Connected successfully' };
  } catch (err: unknown) {
    const friendly = classifyError(err, config.model).message;
    return { ok: false, message: friendly };
  }
}
