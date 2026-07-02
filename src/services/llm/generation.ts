import type { LLMConfig, GeneratedFruit } from '../../types';
import { DEFAULT_LLM_CONFIG } from '../../types';
import { getClient } from './client';
import { SYSTEM_PROMPT, SUGGEST_FOCUSES_SYSTEM, buildSuggestFocusesPrompt, buildRegenerateFruitPrompt, buildFruitsUserPrompt } from './prompts';
import { cleanJson, fallbackParse } from './parsers';
import { getFriendlyMessage } from './errors';

export async function generateFruits(
  config: LLMConfig,
  goal: string,
  more: string[],
  exclude: string[],
  normal: string[],
  extraGuidance: string | undefined,
  focuses: string[],
  count: number
): Promise<GeneratedFruit[]> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });

  const userContent = buildFruitsUserPrompt({
    goal,
    focuses,
    extraGuidance,
    more,
    exclude,
    normal,
    count,
  });

  try {
    const completion = await client.chat.completions.create({
      model: config.model || DEFAULT_LLM_CONFIG.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userContent },
      ],
      temperature: 0.82,
    });

    const raw = completion.choices[0]?.message?.content ?? '';
    const cleaned = cleanJson(raw);

    let rawFruits: any[] = [];

    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed?.fruits)) {
        rawFruits = parsed.fruits;
      } else if (Array.isArray(parsed)) {
        rawFruits = parsed;
      }
    } catch {
      /* recovery below */
    }

    if (rawFruits.length === 0) {
      const fruitsArrayMatch = cleaned.match(/"fruits"\s*:\s*(\[[\s\S]*?\])/);
      if (fruitsArrayMatch) {
        try {
          const arr = JSON.parse(fruitsArrayMatch[1]);
          if (Array.isArray(arr)) rawFruits = arr;
        } catch {}
      }
    }

    let fruits: GeneratedFruit[] = rawFruits
      .map((item) => {
        if (typeof item === 'string') {
          const title = item.trim();
          return { title: title.slice(0, 60), context: '' };
        }
        if (item && typeof item === 'object') {
          const title = (item.title || item.text || '').toString().trim();
          const context = (item.context || item.description || '').toString().trim();
          return { title, context };
        }
        return null;
      })
      .filter((f): f is GeneratedFruit => !!f && !!f.title);

    fruits = fruits.map((f) => ({
      title: f.title.split(/\s+/).slice(0, 6).join(' '),
      context: f.context,
    })).slice(0, count);

    if (fruits.length === 0) {
      const fallbackStrings = fallbackParse(raw, count);
      fruits = fallbackStrings.map((t) => ({ title: t, context: '' }));
    }

    return fruits;
  } catch (err: any) {
    const friendly = getFriendlyMessage(err, config.model);
    // Preserve the original error (with stack) so the server can log the real cause
    const wrapped = new Error(friendly);
    (wrapped as any).cause = err;
    throw wrapped;
  }
}

export async function suggestNextFocuses(
  config: LLMConfig,
  board: import('../../types').Board
): Promise<string[]> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const model = config.model || DEFAULT_LLM_CONFIG.model;

  const lastPhase = board.phases[board.phases.length - 1];
  const lastPhaseSummary = lastPhase 
    ? lastPhase.fruits
        .filter(f => f.status === 'more')
        .map(f => `${f.title}${f.context ? ' — ' + f.context : ''}`)
        .join('\n') 
    : '';

  const prompt = buildSuggestFocusesPrompt(
    board.objective,
    board.focuses || [],
    lastPhaseSummary
  );

  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: SUGGEST_FOCUSES_SYSTEM },
        { role: 'user', content: prompt }
      ],
      temperature: 0.8,
    });

    const content = completion.choices[0]?.message?.content || '[]';
    const cleaned = cleanJson(content);
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch (err) {
    return ['Focus on the strongest "more" ideas from the last phase', 'Consider practical next steps'];
  }
}

export async function regenerateSingleFruit(
  config: LLMConfig,
  goal: string,
  focuses: string[],
  lastPhaseFruits: any[],
  currentFruit: { title: string; context: string }
): Promise<GeneratedFruit> {
  const client = getClient(config, { dangerouslyAllowBrowser: true });
  const model = config.model || DEFAULT_LLM_CONFIG.model;

  const more = lastPhaseFruits.filter((f: any) => f.status === 'more').map((f: any) => f.title);
  const exclude = lastPhaseFruits.filter((f: any) => f.status === 'exclude').map((f: any) => f.title);

  const prompt = buildRegenerateFruitPrompt(goal, focuses, more, exclude, currentFruit);

  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.85,
    });

    const content = completion.choices[0]?.message?.content || '{}';
    const cleaned = cleanJson(content);
    const parsed = JSON.parse(cleaned);
    return {
      title: parsed.title || 'Alternative idea',
      context: parsed.context || 'A different angle on the topic.'
    };
  } catch {
    return { title: 'Alternative idea', context: 'Consider a different direction.' };
  }
}
